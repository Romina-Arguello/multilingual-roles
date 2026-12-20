// Reads the reply of the LLM grader: free text with one ```json block of verdicts.

// The content between ```json and the next closing fence (lazy: stops at the first one).
const JSON_BLOCK = /```json\s*([\s\S]*?)```/;
const DROPPED_FEEDBACK_WARNING =
  'The eval_feedback of the grader reply does not follow the schema ' +
  '{ suggestions: [{ assertion, reason }], overall }: it was dropped.';

/**
 * Extracts the verdicts of the grader from its reply.
 * @param {string} reply - The final text of the grader.
 * @param {{ id: string, turn: number }[]} toGrade - The assertions asked in task.md.
 * @returns {{ verdicts: { id: string, turn: number, passed: boolean, evidence: string }[],
 *   eval_feedback?: object, warnings: string[] }} The parsed json block, plus the warnings
 *   about what was dropped (empty when nothing was).
 * @throws {Error} If the reply has no ```json block, if the block is not valid JSON, or if
 *   a verdict is malformed, or if the verdicts do not match the asked assertions
 *   (missing, duplicate or unknown).
 */
export function parseGraderReply(reply, toGrade) {
  const parsed = parseJsonBlock(reply);
  // Validate at the boundary: after this, the rest of the code can trust the verdicts.
  assertWellFormed(parsed);
  assertMatchesAsked(parsed.verdicts, toGrade);
  return dropMalformedFeedback(parsed);
}

/**
 * Proportionate validation: eval_feedback is advisory and never changes the verdicts,
 * so a malformed one is dropped with a warning instead of failing the whole run.
 * @param {{ eval_feedback?: unknown }} parsed - A reply whose verdicts are already checked.
 * @returns {object} The reply without a malformed eval_feedback, with its warnings.
 */
function dropMalformedFeedback(parsed) {
  if (parsed.eval_feedback === undefined || isEvalFeedback(parsed.eval_feedback)) {
    return { ...parsed, warnings: [] };
  }
  // Rest destructuring: every property except eval_feedback.
  const { eval_feedback: _dropped, ...rest } = parsed;
  return { ...rest, warnings: [DROPPED_FEEDBACK_WARNING] };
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
 * Checks the types of the grader's answer. passed is a strict boolean: the grader
 * decides what the script left undecided, so it may not answer null itself.
 * eval_feedback is not checked here: see dropMalformedFeedback.
 * @param {unknown} parsed - The parsed json block.
 * @throws {Error} On the first malformed verdict.
 */
function assertWellFormed(parsed) {
  // ?. : the block may hold null or a number, which have no verdicts property.
  if (!Array.isArray(parsed?.verdicts)) {
    throw new Error('The grader reply has no verdicts array.');
  }
  for (const verdict of parsed.verdicts) {
    const { id, turn, passed, evidence } = verdict ?? {};
    if (typeof id !== 'string' || !Number.isInteger(turn)) {
      throw new Error(`A verdict has no string id or no integer turn: ${JSON.stringify(verdict)}`);
    }
    if (typeof passed !== 'boolean') {
      throw new Error(`The verdict for ${assertionKey(verdict)} has no boolean passed.`);
    }
    if (typeof evidence !== 'string' || evidence.trim() === '') {
      throw new Error(`The verdict for ${assertionKey(verdict)} has no evidence.`);
    }
  }
}

/**
 * Tells whether a value has the eval_feedback shape of the skill-creator schema.
 * @param {unknown} feedback
 * @returns {boolean}
 */
function isEvalFeedback(feedback) {
  return (
    Array.isArray(feedback?.suggestions) &&
    feedback.suggestions.every(
      (suggestion) =>
        typeof suggestion?.assertion === 'string' && typeof suggestion?.reason === 'string',
    ) &&
    typeof feedback.overall === 'string'
  );
}

/**
 * The identity of an assertion: the same id may exist at turn 1 and turn 2.
 * Shared with mergeGrading, which matches the verdicts with the same key.
 * @param {{ id: string, turn: number }} assertion
 * @returns {string} e.g. "turn 2 · 01-save-label".
 */
export function assertionKey({ id, turn }) {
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
