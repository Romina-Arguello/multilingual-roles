// Prepares the files given to the LLM grader. The grader is blind: it must not
// learn which configuration (with_skill or without_skill) produced the run.
import { cp } from 'node:fs/promises';
import { relative } from 'node:path';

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
 */
export function renderProjectChanges(turns) {
  return turns
    .map(({ turn, changes }) =>
      [
        `## Turn ${turn}`,
        renderList('Uncommitted files', changes.files),
        renderList('New commits', changes.commits),
      ].join('\n\n'),
    )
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
