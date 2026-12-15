// Reads the reply of the LLM grader: free text with one ```json block of verdicts.

// The content between ```json and the next closing fence (lazy: stops at the first one).
const JSON_BLOCK = /```json\s*([\s\S]*?)```/;

/**
 * Extracts the verdicts of the grader from its reply.
 * @param {string} reply - The final text of the grader.
 * @param {{ id: string, turn: number }[]} toGrade - The assertions asked in task.md.
 * @returns {{ verdicts: { id: string, turn: number, passed: boolean, evidence: string }[],
 *   eval_feedback?: string }} The parsed json block.
 * @throws {Error} If the reply has no ```json block, if the block is not valid JSON, or if
 *   the verdicts do not match the asked assertions (missing, duplicate or unknown).
 */
export function parseGraderReply(reply, toGrade) {
  const parsed = parseJsonBlock(reply);
  assertMatchesAsked(parsed.verdicts, toGrade);
  return parsed;
}

/**
 * Parses the ```json block of a reply.
 * @param {string} reply
 * @returns {object}
 * @throws {Error} If there is no block, or if the block is not valid JSON.
 */
function parseJsonBlock(reply) {
  const match = JSON_BLOCK.exec(reply);
  if (match === null) {
    throw new Error('The grader reply has no ```json block.');
  }
  try {
    return JSON.parse(match[1]);
  } catch (error) {
    // grade.js prints only the message: it repeats the parser's position; cause keeps the rest.
    throw new Error(`The json block of the grader reply is not valid JSON: ${error.message}`, {
      cause: error,
    });
  }
}

/**
 * The identity of an assertion: the same id may exist at turn 1 and turn 2.
 * @param {{ id: string, turn: number }} assertion
 * @returns {string} e.g. "turn 2 · 01-save-label".
 */
function assertionKey({ id, turn }) {
  return `turn ${turn} · ${id}`;
}

/**
 * Checks that the verdicts grade each asked assertion exactly once, and nothing else.
 * @param {{ id: string, turn: number }[]} verdicts
 * @param {{ id: string, turn: number }[]} toGrade
 * @throws {Error} On the first unknown, duplicate or missing assertion.
 */
function assertMatchesAsked(verdicts, toGrade) {
  const asked = new Set(toGrade.map(assertionKey));
  const seen = new Set();

  for (const verdict of verdicts) {
    const key = assertionKey(verdict);
    if (!asked.has(key)) {
      throw new Error(`The grader graded an assertion that was not asked: ${key}.`);
    }
    if (seen.has(key)) {
      throw new Error(`The grader graded ${key} more than once.`);
    }
    seen.add(key);
  }

  const missing = [...asked].find((key) => !seen.has(key));
  if (missing !== undefined) {
    throw new Error(`The grader did not grade ${missing}.`);
  }
}
