// Grading engine: runs the deterministic checks of a case on one run folder, and marks
// every other assertion as left to the LLM grader.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const DELEGATED_EVIDENCE = 'No script: left to the LLM grader.';

/**
 * Grades the assertions of one run with the scripts of its case.
 * @param {{ loadedCase: { graders: { id: string, text: string }[],
 *   gradersTurn2: { id: string, text: string }[] },
 *   caseChecks: { checks: Object<string, Function>, checksTurn2: Object<string, Function> },
 *   runDir: string }} params
 *   loadedCase: from loadCase; caseChecks: the exports of the case's checks.js;
 *   runDir: a results/<date>/<case>/<config>/run-N/ folder.
 * @returns {Promise<{ id: string, turn: number, text: string, passed: boolean | null,
 *   evidence: string, source: 'script' | 'llm' }[]>} One result per assertion, in the
 *   order of the graders (turn 1, then turn 2).
 */
export async function gradeRun({ loadedCase, caseChecks, runDir }) {
  // The run context: the same object for every check, whatever it reads.
  const meta = JSON.parse(await readFile(join(runDir, 'meta.json'), 'utf8'));
  const run = { runDir, projectDir: join(runDir, 'project'), meta };

  // One group per turn, each with its own dispatch table: the same id may exist in both.
  const turns = [
    { turn: 1, graders: loadedCase.graders, checks: caseChecks.checks },
    { turn: 2, graders: loadedCase.gradersTurn2, checks: caseChecks.checksTurn2 },
  ];

  const results = [];
  for (const { turn, graders, checks } of turns) {
    for (const grader of graders) {
      results.push(await gradeAssertion(grader, turn, checks[grader.id], run));
    }
  }
  return results;
}

/**
 * Grades one assertion: with its script if it has one, otherwise delegated to the LLM.
 * @param {{ id: string, text: string }} grader - One assertion, from loadCase.
 * @param {number} turn - The turn the assertion is about.
 * @param {Function | undefined} check - Its function in the dispatch table, if any.
 * @param {{ runDir: string, projectDir: string, meta: object }} run - The run context.
 */
async function gradeAssertion(grader, turn, check, run) {
  const base = { id: grader.id, turn, text: grader.text };
  if (check === undefined) {
    return { ...base, passed: null, evidence: DELEGATED_EVIDENCE, source: 'llm' };
  }
  // await works on sync checks too: await of a plain value just returns it.
  const { passed, evidence } = await check(run);
  // null = the script could not decide: the LLM grader decides, with the script's evidence
  // as a clue. Strict === null: false is a real verdict, not "undecided".
  const source = passed === null ? 'llm' : 'script';
  return { ...base, passed, evidence, source };
}
