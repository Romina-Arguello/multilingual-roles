// Launches the LLM grader: a claude -p session in its own blind folder.
import { rm } from 'node:fs/promises';
import { runAgent } from './agent.js';
import { prepareGraderFolder } from './grader-input.js';
import { parseGraderReply } from './grader-reply.js';
import { mergeGrading } from './grading.js';

// Option A of the design: a stronger judge, and another model than the one graded (Sonnet).
const GRADER_MODEL = 'claude-opus-5-5';
// Least privilege: the grader reads its folder; it cannot write files or run commands.
const GRADER_TOOLS = ['Read', 'Glob', 'Grep'];
// A stuck grader must not block the grading of the other runs. The pilot
// measured at most 15.7 s per grading (8 runs): 90 s leaves about 6x headroom.
const GRADER_TIMEOUT_SECONDS = 90;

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

/**
 * Grades the undecided assertions of one run with the LLM grader, then merges its
 * verdicts with the script results into the content of grading.json.
 * @param {{ loadedCase: { prompt: string, followups: string[] }, runDir: string,
 *   scriptResults: object[], specExcerpts: string, prompt: string }} params
 *   loadedCase: from loadCase; runDir: a run-N folder saved by runOnce;
 *   scriptResults: from gradeRun; specExcerpts: from excerptsFromRefs;
 *   prompt: the grader instructions (grader/instructions.md).
 * @param {{ command?: string, commandArgs?: string[] }} [launcher] - As in runGrader.
 * @returns {Promise<{ grading: object, events: object[], warnings: string[] }>} grading:
 *   the content of grading.json; events: the stream-json output of the grader, to save for
 *   audit and cost; warnings: what was dropped from the reply (see parseGraderReply).
 * @throws {Error} If the grader fails or if its reply is malformed (see parseGraderReply).
 *   For a malformed reply, the error has an events property: the grader's stream-json output.
 */
export async function gradeWithLlm(
  { loadedCase, runDir, scriptResults, specExcerpts, prompt },
  launcher = {},
) {
  const toGrade = scriptResults.filter((result) => result.passed === null);
  // Guard clause: nothing left to decide, so no grader and no quota spent.
  if (toGrade.length === 0) {
    return {
      grading: mergeGrading({ scriptResults, reply: { verdicts: [] } }),
      events: [],
      warnings: [],
    };
  }
  const graderDir = await prepareGraderFolder({
    loadedCase,
    runDir,
    expectations: scriptResults,
    specExcerpts,
  });
  try {
    const { text, events } = await runGrader({ graderDir, prompt }, launcher);
    let reply;
    try {
      reply = parseGraderReply(text, toGrade);
    } catch (error) {
      // The grader ran and spent quota: its events go with the error, so the caller can
      // still save its reply for audit.
      error.events = events;
      throw error;
    }
    return { grading: mergeGrading({ scriptResults, reply }), events, warnings: reply.warnings };
  } finally {
    // finally: deleted even when the grader fails or its reply is malformed.
    // maxRetries: on Windows a folder can stay locked a few ms after a process ends.
    await rm(graderDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
