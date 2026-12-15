// Grading engine: runs the deterministic checks of a case on one run folder, and marks
// every other assertion as left to the LLM grader.
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertionKey } from './grader-reply.js';

const DELEGATED_EVIDENCE = 'No script: left to the LLM grader.';
const CHECKS_FILE = 'checks.js';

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
 * @throws {Error} If a key of a dispatch table matches no assertion of its turn.
 */
export async function gradeRun({ loadedCase, caseChecks, runDir }) {
  // One group per turn, each with its own dispatch table: the same id may exist in both.
  const turns = [
    { turn: 1, graders: loadedCase.graders, checks: caseChecks.checks },
    { turn: 2, graders: loadedCase.gradersTurn2, checks: caseChecks.checksTurn2 },
  ];
  // Fail fast: a broken table stops everything before any check runs.
  turns.forEach(assertKnownIds);

  // The run context: the same object for every check, whatever it reads.
  const meta = JSON.parse(await readFile(join(runDir, 'meta.json'), 'utf8'));
  const run = { runDir, projectDir: join(runDir, 'project'), meta };

  const results = [];
  for (const { turn, graders, checks } of turns) {
    for (const grader of graders) {
      results.push(await gradeAssertion(grader, turn, checks[grader.id], run));
    }
  }
  return results;
}

/**
 * Loads the dispatch tables of a case from its checks.js, and checks their keys.
 * @param {string} caseDir - Absolute path of the case folder.
 * @param {{ graders: { id: string }[], gradersTurn2: { id: string }[] }} loadedCase
 *   From loadCase.
 * @returns {Promise<{ checks: Object<string, Function>, checksTurn2: Object<string, Function> }>}
 *   Empty tables when the case has no checks.js (every assertion goes to the LLM grader).
 * @throws {Error} If a key of a table matches no assertion of its turn.
 */
export async function loadCaseChecks(caseDir, loadedCase) {
  const checksPath = join(caseDir, CHECKS_FILE);
  try {
    await access(checksPath);
  } catch (error) {
    if (error.code === 'ENOENT') return { checks: {}, checksTurn2: {} };
    throw error;
  }

  // Dynamic import: import() as a function, at run time, with a path known only now.
  // It takes a URL, and a Windows path (C:\Users\...) is not one:
  // pathToFileURL turns it into file:///C:/Users/...
  const module = await import(pathToFileURL(checksPath).href);
  // ??: a case may export only one of the two tables.
  const caseChecks = { checks: module.checks ?? {}, checksTurn2: module.checksTurn2 ?? {} };

  assertKnownIds({ turn: 1, graders: loadedCase.graders, checks: caseChecks.checks });
  assertKnownIds({ turn: 2, graders: loadedCase.gradersTurn2, checks: caseChecks.checksTurn2 });
  return caseChecks;
}

/**
 * Reads a file of the final project of a run, for the checks of a case.
 * @param {{ projectDir: string }} run - The run context.
 * @param {string} file - Path relative to the project, e.g. "contact.html".
 * @returns {Promise<string | undefined>} The content, or undefined if the file is missing
 *   (the agent did not create it: an answer for the check, not a crash).
 */
export async function readProjectFile(run, file) {
  try {
    // "return await" (not just "return"): a rejection is caught here, not by the caller.
    return await readFile(join(run.projectDir, file), 'utf8');
  } catch (error) {
    // Only "file not found" means "missing"; any other error is real.
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

/**
 * Throws if a key of the dispatch table matches no assertion of the turn: without this
 * guard, a typo in checks.js would silently send the assertion to the LLM grader.
 * @param {{ turn: number, graders: { id: string }[], checks: Object<string, Function> }} group
 * @throws {Error} Naming the unknown keys and the valid assertion ids.
 */
function assertKnownIds({ turn, graders, checks }) {
  // Set: a collection without duplicates, with a fast has() lookup.
  const ids = new Set(graders.map((grader) => grader.id));
  // Object.keys: the property names of the object, i.e. the keys of the table.
  const unknown = Object.keys(checks).filter((id) => !ids.has(id));
  if (unknown.length > 0) {
    throw new Error(
      `Turn ${turn} checks match no assertion: ${unknown.join(', ')}. `
      + `Assertion ids: ${[...ids].join(', ')}`,
    );
  }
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

/**
 * Merges the script results and the grader verdicts into the expectations of grading.json.
 * A verdict decided by the script (true or false) is final; the grader fills the nulls.
 * @param {{ scriptResults: { id: string, turn: number, text: string, passed: boolean | null,
 *   evidence: string }[], reply: { verdicts: { id: string, turn: number, passed: boolean,
 *   evidence: string }[], eval_feedback?: object } }} params
 *   scriptResults: from gradeRun; reply: from parseGraderReply, which already checked
 *   that it grades each null of scriptResults exactly once.
 * @returns {{ expectations: { text: string, passed: boolean, evidence: string }[],
 *   summary: { passed: number, failed: number, total: number, pass_rate: number },
 *   eval_feedback?: object }} The content of grading.json. expectations follow the order
 *   of scriptResults (the order of the graders), whatever the grader's order.
 */
export function mergeGrading({ scriptResults, reply }) {
  // Map: find a verdict by its key, not by its position in the reply.
  const verdicts = new Map(reply.verdicts.map((verdict) => [assertionKey(verdict), verdict]));

  const expectations = scriptResults.map((result) => {
    const final = result.passed === null ? verdicts.get(assertionKey(result)) : result;
    return { text: result.text, passed: final.passed, evidence: final.evidence };
  });

  // Counted by Node, not by the grader: an LLM can miscount.
  const passed = expectations.filter((expectation) => expectation.passed).length;
  const total = expectations.length;
  const summary = {
    passed,
    failed: total - passed,
    total,
    // A fraction rounded to two decimals (0.67), as in the skill-creator schema.
    pass_rate: Math.round((passed / total) * 100) / 100,
  };

  // Optional: present only when the grader raised something about the evals.
  return reply.eval_feedback === undefined
    ? { expectations, summary }
    : { expectations, summary, eval_feedback: reply.eval_feedback };
}
