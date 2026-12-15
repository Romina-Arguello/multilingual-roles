// Reads the reply of the LLM grader: free text with one ```json block of verdicts.

// The content between ```json and the next closing fence (lazy: stops at the first one).
const JSON_BLOCK = /```json\s*([\s\S]*?)```/;

/**
 * Extracts the verdicts of the grader from its reply.
 * @param {string} reply - The final text of the grader.
 * @param {{ id: string, turn: number }[]} toGrade - The assertions asked in task.md.
 * @returns {{ verdicts: { id: string, turn: number, passed: boolean, evidence: string }[],
 *   eval_feedback?: string }} The parsed json block.
 */
export function parseGraderReply(reply, toGrade) {
  const [, json] = JSON_BLOCK.exec(reply);
  return JSON.parse(json);
}
