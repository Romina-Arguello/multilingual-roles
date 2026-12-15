// Reads the reply of the LLM grader: free text with one ```json block of verdicts.

// The content between ```json and the next closing fence (lazy: stops at the first one).
const JSON_BLOCK = /```json\s*([\s\S]*?)```/;

/**
 * Extracts the verdicts of the grader from its reply.
 * @param {string} reply - The final text of the grader.
 * @param {{ id: string, turn: number }[]} toGrade - The assertions asked in task.md.
 * @returns {{ verdicts: { id: string, turn: number, passed: boolean, evidence: string }[],
 *   eval_feedback?: string }} The parsed json block.
 * @throws {Error} If the reply has no ```json block, or if the block is not valid JSON.
 */
export function parseGraderReply(reply, toGrade) {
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
