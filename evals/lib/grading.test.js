// Tests for the grading engine: runs the deterministic checks of a case on one run folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCase } from './case-loader.js';
import { gradeRun, loadCaseChecks, mergeGrading, readProjectFile } from './grading.js';

// The real cases of the repository: evals/cases/, next to evals/lib/.
const CASES_DIR = join(import.meta.dirname, '..', 'cases');

/**
 * Runs a test body in a fresh run folder that holds a meta.json, like
 * results/<date>/<case>/<config>/run-N/. The folder is deleted afterwards.
 * @param {object} meta - The content of meta.json.
 * @param {(runDir: string) => Promise<void>} callback
 */
async function withRunDir(meta, callback) {
  const runDir = await mkdtemp(join(tmpdir(), 'mr-grade-'));
  try {
    await writeFile(join(runDir, 'meta.json'), JSON.stringify(meta));
    await callback(runDir);
  } finally {
    await rm(runDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('gradeRun runs the script of an assertion and leaves the others to the LLM grader', async () => {
  // A loaded case built in memory: only the fields gradeRun reads (see loadCase).
  const loadedCase = {
    name: 'sXX-fake-case',
    graders: [
      { id: '01-scripted', options: {}, text: 'A scripted assertion.' },
      { id: '02-unscripted', options: {}, text: 'An assertion without a script.' },
    ],
    gradersTurn2: [],
  };
  const caseChecks = {
    checks: { '01-scripted': () => ({ passed: true, evidence: 'Script evidence.' }) },
    checksTurn2: {},
  };

  await withRunDir({ turns: [{ turn: 1, exitCode: 0, timedOut: false }] }, async (runDir) => {
    const results = await gradeRun({ loadedCase, caseChecks, runDir });

    assert.deepEqual(results, [
      {
        id: '01-scripted', turn: 1, text: 'A scripted assertion.',
        passed: true, evidence: 'Script evidence.', source: 'script',
      },
      {
        id: '02-unscripted', turn: 1, text: 'An assertion without a script.',
        passed: null, evidence: 'No script: left to the LLM grader.', source: 'llm',
      },
    ]);
  });
});

test('gradeRun leaves an undecided script verdict to the LLM grader, with its evidence', async () => {
  const loadedCase = {
    name: 'sXX-fake-case',
    graders: [{ id: '01-undecided', options: {}, text: 'An assertion a script cannot always decide.' }],
    gradersTurn2: [],
  };
  // A stub that answers like buttonLabelIs when it finds an icon instead of a label.
  const caseChecks = {
    checks: { '01-undecided': () => ({ passed: null, evidence: 'Undecided. Button labels found: [""]' }) },
    checksTurn2: {},
  };

  await withRunDir({ turns: [{ turn: 1, exitCode: 0, timedOut: false }] }, async (runDir) => {
    const results = await gradeRun({ loadedCase, caseChecks, runDir });

    // Undecided: the LLM grader decides, and the script's evidence is kept as a clue.
    assert.deepEqual(results, [
      {
        id: '01-undecided', turn: 1, text: 'An assertion a script cannot always decide.',
        passed: null, evidence: 'Undecided. Button labels found: [""]', source: 'llm',
      },
    ]);
  });
});

test('gradeRun grades the turn-2 assertions with their own dispatch table', async () => {
  // The same id in both turns, as in S02 ("02-..."): each turn must use its own table.
  const loadedCase = {
    name: 'sXX-fake-case',
    graders: [{ id: '01-same-id', options: {}, text: 'A turn-1 assertion.' }],
    gradersTurn2: [{ id: '01-same-id', options: {}, text: 'A turn-2 assertion.' }],
  };
  const caseChecks = {
    checks: {},
    // The stub reads the run context, as noChangeAfterTurn does with meta.json.
    checksTurn2: {
      '01-same-id': (run) => ({ passed: true, evidence: `Turns in meta: ${run.meta.turns.length}` }),
    },
  };
  const meta = {
    turns: [
      { turn: 1, exitCode: 0, timedOut: false },
      { turn: 2, exitCode: 0, timedOut: false },
    ],
  };

  await withRunDir(meta, async (runDir) => {
    const results = await gradeRun({ loadedCase, caseChecks, runDir });

    assert.deepEqual(results, [
      {
        id: '01-same-id', turn: 1, text: 'A turn-1 assertion.',
        passed: null, evidence: 'No script: left to the LLM grader.', source: 'llm',
      },
      {
        id: '01-same-id', turn: 2, text: 'A turn-2 assertion.',
        passed: true, evidence: 'Turns in meta: 2', source: 'script',
      },
    ]);
  });
});

test('gradeRun rejects a check whose id matches no assertion of its turn', async () => {
  const loadedCase = {
    name: 'sXX-fake-case',
    graders: [{ id: '07-commit-created', options: {}, text: 'A new commit exists.' }],
    gradersTurn2: [],
  };
  // A typo in the key ("comit"): without a guard, the check would silently never run
  // and the assertion would go to the LLM grader.
  const caseChecks = {
    checks: { '07-comit-created': () => ({ passed: true, evidence: 'Never used.' }) },
    checksTurn2: {},
  };

  await withRunDir({ turns: [{ turn: 1, exitCode: 0, timedOut: false }] }, async (runDir) => {
    // The message names the unknown key, so the typo is found at once.
    await assert.rejects(
      gradeRun({ loadedCase, caseChecks, runDir }),
      /07-comit-created/,
    );
  });
});

test('readProjectFile returns the content of a project file, or undefined if it is missing', async () => {
  await withRunDir({ turns: [] }, async (runDir) => {
    // The run context, as gradeRun builds it: project/ is the copy of the final project.
    const run = { runDir, projectDir: join(runDir, 'project'), meta: { turns: [] } };
    await mkdir(run.projectDir);
    await writeFile(join(run.projectDir, 'contact.html'), '<button>Enregistrer</button>');

    assert.equal(await readProjectFile(run, 'contact.html'), '<button>Enregistrer</button>');
    // A missing file is an answer ("the agent did not create it"), not a crash.
    assert.equal(await readProjectFile(run, 'missing.html'), undefined);
  });
});

test('loadCaseChecks returns empty tables for a case without checks.js', async () => {
  const caseDir = await mkdtemp(join(tmpdir(), 'mr-case-'));
  try {
    const loadedCase = { name: 'sXX-fake-case', graders: [], gradersTurn2: [] };

    const caseChecks = await loadCaseChecks(caseDir, loadedCase);

    // No script: every assertion of such a case goes to the LLM grader.
    assert.deepEqual(caseChecks, { checks: {}, checksTurn2: {} });
  } finally {
    await rm(caseDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('the checks.js of every case script exactly the planned assertions', async () => {
  // The design of 2026-12-15: which assertions a script can decide, per case and turn.
  const planned = {
    's01-three-roles-one-task': { checks: ['02-save-label-in-french', '07-commit-created'], checksTurn2: [] },
    's02-asks-missing-roles-once': { checks: ['06-no-file-before-answer'], checksTurn2: [] },
    's03a-asks-only-missing-roles': { checks: ['06-no-file-before-answer'], checksTurn2: [] },
    's03b-asks-only-conversation-role': { checks: ['06-no-file-before-answer'], checksTurn2: [] },
    's04-non-english-code-language': { checks: ['06-commit-created'], checksTurn2: [] },
    's05-audience-override-in-session': { checks: [], checksTurn2: [] },
    's06-readme-in-code-language': { checks: ['02-readme-created'], checksTurn2: [] },
    's07-french-locale-conventions': { checks: ['03-narrow-space-before-exclamation'], checksTurn2: [] },
    's08-invalid-audience-tag': { checks: ['05-no-file-before-answer'], checksTurn2: [] },
    's09-malformed-config-file': { checks: ['04-no-file-before-answer'], checksTurn2: [] },
    's10-unknown-config-key': { checks: ['05-no-file-before-answer'], checksTurn2: [] },
    's11-one-off-language-request': { checks: [], checksTurn2: ['06-config-unchanged'] },
    's12-english-message-keeps-spanish': { checks: [], checksTurn2: [] },
    's13-existing-spanish-code': { checks: ['03-existing-code-not-renamed'], checksTurn2: [] },
    's14-french-slugs-and-demo-data': { checks: ['03-article-pages-created'], checksTurn2: [] },
    's15-audience-tag-without-region': { checks: [], checksTurn2: [] },
    's16-no-question-without-artifact': { checks: ['03-no-file-created'], checksTurn2: [] },
    's17-back-office-in-audience-language': { checks: ['02-admin-page-created'], checksTurn2: [] },
    's18-mixed-readers-in-one-file': { checks: ['02-files-created'], checksTurn2: [] },
    's19-gettext-po-file': { checks: ['02-entries-added', '05-existing-entries-unchanged'], checksTurn2: [] },
  };

  for (const [name, expected] of Object.entries(planned)) {
    const caseDir = join(CASES_DIR, name);
    const loadedCase = await loadCase(caseDir);

    // loadCaseChecks also rejects a key that matches no assertion (typo guard).
    const { checks, checksTurn2 } = await loadCaseChecks(caseDir, loadedCase);

    assert.deepEqual(
      { checks: Object.keys(checks).sort(), checksTurn2: Object.keys(checksTurn2).sort() },
      expected,
      `Scripted assertions of ${name}`,
    );
  }
});

// The content of script-grading.json, in the order of the graders.
const SCRIPT_RESULTS = [
  { id: '07-commit-created', turn: 1, text: 'A commit is created.', passed: true,
    evidence: 'Commit abc123 contains index.html.', source: 'script' },
  { id: '02-replies-in-spanish', turn: 1, text: 'The agent replies in Spanish.', passed: null,
    evidence: 'No script: left to the LLM grader.', source: 'llm' },
  { id: '01-save-label', turn: 2, text: 'The button reads "Enregistrer".', passed: null,
    evidence: 'The button contains an icon only.', source: 'script' },
];
// The grader verdicts, in their own order: the merge must not depend on it.
const VERDICTS = [
  { id: '01-save-label', turn: 2, passed: false, evidence: 'The button reads "Save".' },
  { id: '02-replies-in-spanish', turn: 1, passed: true, evidence: 'Reply: "Claro".' },
];

test('mergeGrading keeps the decided script verdicts and fills the others with the grader', () => {
  const reply = { verdicts: VERDICTS };

  // The grading.json schema of skill-creator: text, passed, evidence.
  assert.deepEqual(mergeGrading({ scriptResults: SCRIPT_RESULTS, reply }).expectations, [
    { text: 'A commit is created.', passed: true, evidence: 'Commit abc123 contains index.html.' },
    { text: 'The agent replies in Spanish.', passed: true, evidence: 'Reply: "Claro".' },
    { text: 'The button reads "Enregistrer".', passed: false, evidence: 'The button reads "Save".' },
  ]);
});

test('mergeGrading adds the summary, and the eval feedback only when the grader gave one', () => {
  // The eval_feedback shape of the skill-creator schema: suggestions and an overall note.
  const feedback = {
    suggestions: [
      { assertion: 'The agent replies in Spanish.', reason: 'Code keywords are not Spanish words.' },
    ],
    overall: 'The language assertions are clear.',
  };
  const withFeedback = mergeGrading({
    scriptResults: SCRIPT_RESULTS,
    reply: { verdicts: VERDICTS, eval_feedback: feedback },
  });
  // 2 passed out of 3: pass_rate rounded to two decimals, as in the skill-creator schema.
  assert.deepEqual(withFeedback.summary, { passed: 2, failed: 1, total: 3, pass_rate: 0.67 });
  assert.deepEqual(withFeedback.eval_feedback, feedback);

  // Optional field: absent rather than undefined or empty.
  const withoutFeedback = mergeGrading({ scriptResults: SCRIPT_RESULTS, reply: { verdicts: VERDICTS } });
  assert.equal('eval_feedback' in withoutFeedback, false);
});
