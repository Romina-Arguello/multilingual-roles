// Launches the LLM grader: a claude -p session in its own blind folder.
import { runAgent } from './agent.js';

// Option A of the design: a stronger judge, and another model than the one graded (Sonnet).
const GRADER_MODEL = 'claude-opus-5-5';
// Least privilege: the grader reads its folder; it cannot write files or run commands.
const GRADER_TOOLS = ['Read', 'Glob', 'Grep'];

/**
 * Runs the grader in a folder prepared by prepareGraderFolder.
 * @param {{ graderDir: string, prompt: string }} grading - The grader folder and the
 *   instructions sent with -p.
 * @param {{ command?: string, commandArgs?: string[] }} [launcher] - The program to start;
 *   the tests inject a fake claude here.
 * @returns {Promise<{ text: string, events: object[] }>} text: the final reply of the grader
 *   (the result event); events: the whole stream-json output (cost, turns...).
 * @throws {Error} If the grader exits with a code other than 0.
 */
export async function runGrader({ graderDir, prompt }, launcher = {}) {
  const { exitCode, events } = await runAgent(
    {
      workspace: graderDir,
      prompt,
      model: GRADER_MODEL,
      // Same key as the front matter of prompt.md: runAgent turns it into --tools.
      options: { allowed_tools: GRADER_TOOLS },
    },
    launcher,
  );
  // Guard clause: without it, a failed grader ends in an unclear TypeError below.
  if (exitCode !== 0) {
    throw new Error(`The LLM grader failed (exit code ${exitCode}).`);
  }
  const result = events.find((event) => event.type === 'result');
  return { text: result.result, events };
}
