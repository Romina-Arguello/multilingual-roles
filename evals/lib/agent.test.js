// Tests for the agent launcher used by the eval runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAgent } from './agent.js';

// Injected in place of the real claude: free, fast and deterministic.
// process.execPath is the absolute path of the node program running the tests.
const FAKE_CLAUDE = {
  command: process.execPath,
  commandArgs: [join(import.meta.dirname, 'test-doubles', 'fake-claude.js')],
};

/**
 * Runs a test body with a fresh empty folder, deleted afterwards even if the test fails.
 * @param {(workspace: string) => Promise<void>} callback - The test body.
 */
async function withWorkspace(callback) {
  const workspace = await mkdtemp(join(tmpdir(), 'mr-agent-'));
  try {
    await callback(workspace);
  } finally {
    // maxRetries: on Windows a folder can stay locked a few ms after a process ends
    // (EBUSY); Node then retries, waiting retryDelay ms longer each time.
    await rm(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('runs claude headless in the workspace and parses its JSON Lines output', async () => {
  await withWorkspace(async (workspace) => {
    const prompt = '¿Qué diferencia hay entre `let` y `const` en JavaScript?';

    const result = await runAgent({ workspace, prompt }, FAKE_CLAUDE);

    assert.equal(result.exitCode, 0);
    const [init, received, final] = result.events;
    // realpath on both sides: macOS reports /private/var for /var (a symbolic link).
    assert.equal(await realpath(init.cwd), await realpath(workspace));
    assert.deepEqual(received.args, [
      '-p', prompt,
      '--model', 'claude-sonnet-5-5',
      '--setting-sources', 'project,local',
      '--output-format', 'stream-json',
      '--verbose',
    ]);
    assert.equal(final.type, 'result');
  });
});

test('passes the case options: available tools, pre-approved tools and max turns', async () => {
  await withWorkspace(async (workspace) => {
    // Same keys as the front matter of prompt.md (read by loadCase).
    const options = { max_turns: 20, allowed_tools: ['Read', 'Write'] };

    const result = await runAgent({ workspace, prompt: 'Hola', options }, FAKE_CLAUDE);

    const received = result.events.find((event) => event.type === 'fake_args');
    // The case options come after the fixed options checked in the first test.
    assert.deepEqual(received.args.slice(-6), [
      '--tools', 'Read,Write',
      '--allowedTools', 'Read,Write',
      '--max-turns', '20',
    ]);
  });
});

// The node:test timeout fails the test instead of letting it hang if the stop does not work.
test('stops claude when the case timeout is reached', { timeout: 10_000 }, async () => {
  await withWorkspace(async (workspace) => {
    const slowClaude = {
      command: process.execPath,
      commandArgs: [join(import.meta.dirname, 'test-doubles', 'slow-claude.js')],
    };
    const options = { timeout_seconds: 1 };

    const result = await runAgent({ workspace, prompt: 'Hola', options }, slowClaude);

    assert.equal(result.timedOut, true);
    // The events written before the stop are kept: they help to understand the failure.
    assert.equal(result.events[0].type, 'system');
  });
});

test('starts a named session on turn 1 and resumes it on the next turns', async () => {
  await withWorkspace(async (workspace) => {
    // The runner creates one id per run (crypto.randomUUID) and reuses it for every turn.
    const sessionId = '0b9c6a3e-7f1d-4c2a-9e5b-1d2f3a4b5c6d';

    const turn1 = await runAgent({ workspace, prompt: 'Hola', sessionId }, FAKE_CLAUDE);
    const turn2 = await runAgent(
      { workspace, prompt: 'Francés', sessionId, resume: true },
      FAKE_CLAUDE,
    );

    const argsOf = (result) => result.events.find((event) => event.type === 'fake_args').args;
    assert.deepEqual(argsOf(turn1).slice(-2), ['--session-id', sessionId]);
    assert.deepEqual(argsOf(turn2).slice(-2), ['--resume', sessionId]);
  });
});

/**
 * Tells whether a process exists, without stopping it.
 * @param {number} pid - Process id.
 * @returns {boolean}
 */
function isRunning(pid) {
  try {
    // Signal 0 sends nothing: it only checks that the process exists.
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // ESRCH: "no such process".
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}

/**
 * Waits until a process has ended, checking every 50 ms.
 * @param {number} pid - Process id.
 * @param {number} limitMs - Longest wait, in milliseconds.
 * @returns {Promise<boolean>} True if the process ended within the limit.
 */
async function endsWithin(pid, limitMs) {
  const deadline = performance.now() + limitMs;
  while (performance.now() < deadline) {
    if (!isRunning(pid)) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return !isRunning(pid);
}

test('stops the child processes of claude too when the timeout is reached', { timeout: 10_000 }, async () => {
  await withWorkspace(async (workspace) => {
    const treeClaude = {
      command: process.execPath,
      commandArgs: [join(import.meta.dirname, 'test-doubles', 'tree-claude.js')],
    };

    const result = await runAgent({ workspace, prompt: 'Hola', options: { timeout_seconds: 1 } }, treeClaude);

    const { pid } = result.events.find((event) => event.type === 'fake_child');
    try {
      assert.equal(result.timedOut, true);
      // An orphan keeps running and locks the workspace folder on Windows (EBUSY).
      assert.equal(await endsWithin(pid, 2000), true, `child process ${pid} is still running`);
    } finally {
      // If the test fails, we do not leave the orphan behind. We wait for its end:
      // until then it locks the workspace folder, and withWorkspace could not delete it.
      if (isRunning(pid)) {
        process.kill(pid);
        await endsWithin(pid, 2000);
      }
    }
  });
});

test('uses another model when the run names one (the LLM grader)', async () => {
  await withWorkspace(async (workspace) => {
    const result = await runAgent(
      { workspace, prompt: 'Hola', model: 'claude-opus-5-5' },
      FAKE_CLAUDE,
    );

    const received = result.events.find((event) => event.type === 'fake_args');
    // indexOf finds the option; the value is the next argument.
    const modelIndex = received.args.indexOf('--model');
    assert.equal(received.args[modelIndex + 1], 'claude-opus-5-5');
  });
});
