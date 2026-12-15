// Prepares the files given to the LLM grader. The grader is blind: it must not
// learn which configuration (with_skill or without_skill) produced the run.
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { renderRunTranscript } from './transcript.js';

// Paths relative to the project root. .git holds the "chore: initial fixture"
// commit, which contains the skill in with_skill runs; .claude/ and the root
// AGENTS.md were placed by the runner, not written by the agent.
const HIDDEN_PATHS = new Set(['.git', '.claude', 'AGENTS.md']);

/**
 * Copies the final project of a run without the files that reveal its configuration.
 * @param {string} source - The project/ folder of a run.
 * @param {string} target - The folder to create for the grader.
 * @returns {Promise<void>}
 */
export async function filterProject(source, target) {
  await cp(source, target, {
    recursive: true,
    // Called for every file and folder; returning false for a folder skips its content.
    filter: (path) => !HIDDEN_PATHS.has(relative(source, path)),
  });
}

/**
 * Builds the task given to the LLM grader: the assertions the script left undecided,
 * then, as context, the verdicts the script already decided and the spec excerpts.
 * Assertions decided by the script (true or false) are not asked again: they are final.
 * @param {{ expectations: { id: string, turn: number, text: string, passed: boolean | null,
 *   evidence: string, source: 'script' | 'llm' }[], specExcerpts: string }} params
 *   expectations: from gradeRun; specExcerpts: from excerptsFromRefs.
 * @returns {string} The Markdown content of task.md.
 */
export function buildGraderTask({ expectations, specExcerpts }) {
  const toGrade = expectations
    .filter((expectation) => expectation.passed === null)
    .map(renderAssertion);
  const decided = expectations
    .filter((expectation) => expectation.passed !== null)
    .map(renderVerdict);

  return [
    '## Assertions to grade',
    ...toGrade,
    // No empty section: a title with nothing under it is noise for the grader.
    ...(decided.length > 0
      ? ['## Already decided by scripts (for information, do not grade)', decided.join('\n')]
      : []),
    '## Spec excerpts',
    specExcerpts,
  ].join('\n\n');
}

/**
 * Renders one assertion to grade. The evidence of an undecided script is given as a
 * hint, not as a verdict; an assertion without a script gets no hint.
 * @param {{ id: string, turn: number, text: string, evidence: string, source: string }} expectation
 * @returns {string}
 */
function renderAssertion({ id, turn, text, evidence, source }) {
  const lines = [`### Turn ${turn} · \`${id}\``, text];
  if (source === 'script') lines.push(`Script hint (undecided): ${evidence}`);
  return lines.join('\n\n');
}

/**
 * Renders one verdict already decided by a script, as one list item.
 * @param {{ id: string, turn: number, passed: boolean, evidence: string }} expectation
 * @returns {string}
 */
function renderVerdict({ id, turn, passed, evidence }) {
  return `- Turn ${turn} · \`${id}\`: ${passed ? 'PASS' : 'FAIL'}. ${evidence}`;
}

/**
 * Summarizes the project changes recorded by the runner at the end of each turn. The
 * grader cannot see .git (hidden: it would reveal the configuration), so this is how it
 * learns about commits and about files that existed after an early turn.
 * @param {{ turn: number, changes: { files: string[], commits: string[] } }[]} turns
 *   meta.turns of a run; changes are counted from the initial fixture commit.
 * @returns {string} The Markdown content of changes.md.
 * @throws {Error} When a turn has no changes: its meta.json was written by an older runner.
 */
export function renderProjectChanges(turns) {
  return turns
    .map(({ turn, changes }) => {
      // Guard clause: meta.json comes from disk, maybe from an older version of the runner.
      if (changes === undefined) {
        throw new Error(
          `Turn ${turn} has no recorded changes: ` +
            'this run is older than the change recording, run it again.',
        );
      }
      return [
        `## Turn ${turn}`,
        renderList('Uncommitted files', changes.files),
        renderList('New commits', changes.commits),
      ].join('\n\n');
    })
    .join('\n\n');
}

/**
 * Renders a labelled list, or "none" when it is empty. Each item is inline code:
 * a git status line can start with a meaningful space (" M file").
 * @param {string} label
 * @param {string[]} items
 * @returns {string}
 */
function renderList(label, items) {
  if (items.length === 0) return `${label}: none`;
  const lines = items.map((item) => `- \`${item}\``);
  return [`${label}:`, lines.join('\n')].join('\n\n');
}

/**
 * Creates the folder the LLM grader works in: the run, as seen by a blind grader.
 * @param {{ loadedCase: { prompt: string, followups: string[] }, runDir: string,
 *   expectations: object[], specExcerpts: string }} params - loadedCase gives the prompts
 *   (they are not in the .jsonl files: claude received them with -p); runDir is a run-N
 *   folder saved by runOnce; expectations and specExcerpts go to task.md.
 * @returns {Promise<string>} Path of a new mr-grade-xxxxxx folder in the system temp
 *   folder, holding transcript.md, changes.md, task.md and the filtered project/.
 *   The caller deletes it.
 */
export async function prepareGraderFolder({ loadedCase, runDir, expectations, specExcerpts }) {
  const meta = JSON.parse(await readFile(join(runDir, 'meta.json'), 'utf8'));
  const prompts = [loadedCase.prompt, ...loadedCase.followups];
  const turns = [];
  // meta.turns, not prompts: after a failed turn, the next ones were never sent.
  for (const { turn } of meta.turns) {
    const events = parseJsonLines(await readFile(join(runDir, `turn-${turn}.jsonl`), 'utf8'));
    turns.push({ prompt: prompts[turn - 1], events });
  }

  const graderDir = await mkdtemp(join(tmpdir(), 'mr-grade-'));
  try {
    await writeFile(join(graderDir, 'transcript.md'), renderRunTranscript(turns));
    await writeFile(join(graderDir, 'changes.md'), renderProjectChanges(meta.turns));
    await writeFile(join(graderDir, 'task.md'), buildGraderTask({ expectations, specExcerpts }));
    await filterProject(join(runDir, 'project'), join(graderDir, 'project'));
    return graderDir;
  } catch (error) {
    // A half-built folder is useless and the caller never got its path: we delete it.
    await rm(graderDir, { recursive: true, force: true });
    throw error;
  }
}

/**
 * Parses a saved turn-N.jsonl file: one JSON object per non-empty line.
 * @param {string} text
 * @returns {object[]}
 */
function parseJsonLines(text) {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));
}
