// Runs one eval case once and saves what happened in a run folder.
import { randomUUID } from 'node:crypto';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MODEL, runAgent } from './agent.js';
import { projectChanges } from './git-project.js';
import { createWorkspace } from './workspace.js';

/**
 * Runs one case once, then saves the transcript and the metadata in runDir.
 * @param {{ loadedCase: object, withSkill: boolean, skillDir?: string, runDir: string }} run -
 *   The case (from loadCase), the configuration and the folder where results are saved.
 * @param {{ command?: string, commandArgs?: string[] }} [launcher] - Passed to runAgent;
 *   the tests inject a fake claude here.
 * @returns {Promise<object>} The metadata saved in meta.json.
 */
export async function runOnce(run, launcher = {}) {
  const { loadedCase, withSkill, skillDir, runDir } = run;
  const workspace = await createWorkspace(loadedCase, { withSkill, skillDir });
  // Created here, not by claude: we must know it to resume the session on turn 2.
  const sessionId = randomUUID();

  try {
    // recursive: creates the missing parent folders, and no error if runDir already exists.
    await mkdir(runDir, { recursive: true });
    // Turn 1 is the case prompt; the next turns are the answers written in advance.
    const prompts = [loadedCase.prompt, ...loadedCase.followups];
    const turns = [];
    // null: every turn was sent; a number: the turn after which the next ones were skipped.
    let stoppedAfterTurn = null;
    // performance.now(): a monotonic clock in milliseconds, not changed by clock updates.
    const startedAt = performance.now();
    // One turn after the other (await inside the loop): each turn needs the previous one.
    for (const [index, prompt] of prompts.entries()) {
      const turn = index + 1;
      const result = await runAgent(
        { workspace, prompt, options: loadedCase.options, sessionId, resume: turn > 1 },
        launcher,
      );
      await writeFile(join(runDir, `turn-${turn}.jsonl`), toJsonLines(result.events));
      // Snapshot of the project at the end of this turn: the graders can then check
      // what each turn did (e.g. S02: no file before the user answers the question).
      const changes = await projectChanges(workspace);
      turns.push({ turn, exitCode: result.exitCode, timedOut: result.timedOut, changes });
      // A next turn would answer a conversation that broke: we would measure the runner,
      // not the skill. timedOut is checked explicitly, even if exitCode is then null.
      const failed = result.timedOut || result.exitCode !== 0;
      const isLastTurn = turn === prompts.length;
      if (failed && !isLastTurn) {
        stoppedAfterTurn = turn;
        break;
      }
    }

    // Time spent by the agent turns only (not the workspace set-up), in whole milliseconds.
    const durationMs = Math.round(performance.now() - startedAt);

    const meta = {
      case: loadedCase.name,
      config: withSkill ? 'with_skill' : 'without_skill',
      model: MODEL,
      durationMs,
      sessionId,
      turns,
      stoppedAfterTurn,
    };
    // null, 2: indented with 2 spaces, readable by a human.
    await writeFile(join(runDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
    // The graders read the final files and the Git history (commit messages).
    await cp(workspace, join(runDir, 'project'), { recursive: true });
    return meta;
  } finally {
    // Runs even when the agent fails: no temp workspace is ever left behind.
    // maxRetries: on Windows a folder can stay locked a few ms after a process ends
    // (EBUSY); Node then retries, waiting retryDelay ms longer each time.
    await rm(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

/**
 * Serializes events as JSON Lines: one JSON object per line, each line ending with "\n".
 * @param {object[]} events
 * @returns {string}
 */
function toJsonLines(events) {
  return events.map((event) => `${JSON.stringify(event)}\n`).join('');
}
