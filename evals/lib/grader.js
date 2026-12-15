// Launches the LLM grader: a claude -p session in its own blind folder.
import { runAgent } from './agent.js';

// Option A of the design: a stronger judge, and another model than the one graded (Sonnet).
const GRADER_MODEL = 'claude-opus-5-5';
// Least privilege: the grader reads its folder; it cannot write files or run commands.
const GRADER_TOOLS = ['Read', 'Glob', 'Grep'];
// A stuck grader must not block the grading of the other runs. Starting value,
// to adjust with the durations measured in the pilot.
const GRADER_TIMEOUT_SECONDS = 300;

/**
 * Runs the grader in a folder prepared by prepareGraderFolder.
 * @param {{ graderDir: string, prompt: string, timeoutSeconds?: number }} grading - The
 *   grader folder, the instructions sent with -p, and an optional delay (the tests shorten it).
 * @param {{ command?: string, commandArgs?: string[] }} [launcher] - The program to start;
 *   the tests inject a fake claude here.
 * @returns {Promise<{ text: string, events: object[] }>} text: the final reply of the grader
 *   (the result event); events: the whole stream-json output (cost, turns...).
 * @throws {Error} If the grader times out, exits with a code other than 0, or writes
 *   no result event.
 */
export async function runGrader(
  { graderDir, prompt, timeoutSeconds = GRADER_TIMEOUT_SECONDS },
  launcher = {},
) {
  const { exitCode, timedOut, events } = await runAgent(
    {
      workspace: graderDir,
      prompt,
      model: GRADER_MODEL,
      // Same key as the front matter of prompt.md: runAgent turns it into --tools.
      options: { allowed_tools: GRADER_TOOLS, timeout_seconds: timeoutSeconds },
    },
    launcher,
  );
  // timedOut first: after a stop, exitCode is 1 on Windows and would hide the real cause.
  if (timedOut) {
    throw new Error(`The LLM grader timed out after ${timeoutSeconds} s.`);
  }
  // Guard clause: without it, a failed grader ends in an unclear TypeError below.
  if (exitCode !== 0) {
    throw new Error(`The LLM grader failed (exit code ${exitCode}).`);
  }
  const result = events.find((event) => event.type === 'result');
  // Exit code 0 is not enough: without a result event, there is no reply to read.
  if (result === undefined) {
    throw new Error('The LLM grader wrote no result event.');
  }
  return { text: result.result, events };
}
