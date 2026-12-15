// Tests for the launcher of the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runGrader } from './grader.js';

/**
 * Builds a launcher that starts one of the fake claude programs with node.
 * @param {string} fileName - A file of lib/test-doubles/.
 * @returns {{ command: string, commandArgs: string[] }}
 */
function testDouble(fileName) {
  return {
    command: process.execPath,
    commandArgs: [join(import.meta.dirname, 'test-doubles', fileName)],
  };
}

// Prints its arguments and a result event: free, fast and deterministic.
const FAKE_CLAUDE = testDouble('fake-claude.js');
// Never ends by itself (60 s timer): only a timeout stops it.
const SLOW_CLAUDE = testDouble('slow-claude.js');
// Exits with code 1 and writes no result event.
const FAILING_CLAUDE = testDouble('failing-claude.js');
// Exits with code 0 but writes no result event.
const NO_RESULT_CLAUDE = testDouble('no-result-claude.js');

const PROMPT = 'Grade task.md.';

/**
 * Runs a test body with a fresh empty grader folder, deleted afterwards even if it fails.
 * @param {(graderDir: string) => Promise<void>} callback - The test body.
 */
async function withGraderDir(callback) {
  const graderDir = await mkdtemp(join(tmpdir(), 'mr-grade-'));
  try {
    await callback(graderDir);
  } finally {
    // maxRetries: on Windows a folder can stay locked a few ms after a process ends.
    await rm(graderDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('runs the grader in its folder with read-only tools and returns its final text', async () => {
  await withGraderDir(async (graderDir) => {
    const reply = await runGrader({ graderDir, prompt: PROMPT }, FAKE_CLAUDE);

    // The text of the result event written by the fake claude.
    assert.equal(reply.text, 'Fake reply.');
    const init = reply.events.find((event) => event.type === 'system');
    // realpath on both sides: macOS reports /private/var for /var (a symbolic link).
    assert.equal(await realpath(init.cwd), await realpath(graderDir));
    const { args } = reply.events.find((event) => event.type === 'fake_args');
    // Value of an option: the argument right after its name.
    const valueOf = (name) => args[args.indexOf(name) + 1];
    assert.equal(valueOf('-p'), PROMPT);
    assert.equal(valueOf('--model'), 'claude-opus-5-5');
    assert.equal(valueOf('--tools'), 'Read,Glob,Grep');
  });
});

test('rejects with a clear error when the grader fails', async () => {
  await withGraderDir(async (graderDir) => {
    await assert.rejects(
      runGrader({ graderDir, prompt: PROMPT }, FAILING_CLAUDE),
      // A regex on the message: the error says who failed and how.
      /The LLM grader failed \(exit code 1\)/,
    );
  });
});

// The node:test timeout fails the test instead of letting it hang if the stop does not work.
test('rejects with a clear error when the grader times out', { timeout: 10_000 }, async () => {
  await withGraderDir(async (graderDir) => {
    await assert.rejects(
      // timeoutSeconds: 1 instead of the default, so that the test stays fast.
      runGrader({ graderDir, prompt: PROMPT, timeoutSeconds: 1 }, SLOW_CLAUDE),
      /The LLM grader timed out after 1 s/,
    );
  });
});

test('rejects with a clear error when the grader writes no final reply', async () => {
  await withGraderDir(async (graderDir) => {
    await assert.rejects(
      runGrader({ graderDir, prompt: PROMPT }, NO_RESULT_CLAUDE),
      /The LLM grader wrote no result event/,
    );
  });
});
