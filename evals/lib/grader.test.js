// Tests for the launcher of the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runGrader } from './grader.js';

// Injected in place of the real claude: free, fast and deterministic.
const FAKE_CLAUDE = {
  command: process.execPath,
  commandArgs: [join(import.meta.dirname, 'test-doubles', 'fake-claude.js')],
};

// Never ends by itself (60 s timer): only a timeout stops it.
const SLOW_CLAUDE = {
  command: process.execPath,
  commandArgs: [join(import.meta.dirname, 'test-doubles', 'slow-claude.js')],
};

// Exits with code 0 but writes no result event.
const NO_RESULT_CLAUDE = {
  command: process.execPath,
  commandArgs: [join(import.meta.dirname, 'test-doubles', 'no-result-claude.js')],
};

// Same, but exits with code 1 and writes no result event.
const FAILING_CLAUDE = {
  command: process.execPath,
  commandArgs: [join(import.meta.dirname, 'test-doubles', 'failing-claude.js')],
};

test('runs the grader in its folder with read-only tools and returns its final text', async () => {
  const graderDir = await mkdtemp(join(tmpdir(), 'mr-grade-'));
  try {
    const reply = await runGrader({ graderDir, prompt: 'Grade task.md.' }, FAKE_CLAUDE);

    // The text of the result event written by the fake claude.
    assert.equal(reply.text, 'Fake reply.');
    const init = reply.events.find((event) => event.type === 'system');
    assert.equal(await realpath(init.cwd), await realpath(graderDir));
    const { args } = reply.events.find((event) => event.type === 'fake_args');
    // Value of an option: the argument right after its name.
    const valueOf = (name) => args[args.indexOf(name) + 1];
    assert.equal(valueOf('-p'), 'Grade task.md.');
    assert.equal(valueOf('--model'), 'claude-opus-5-5');
    assert.equal(valueOf('--tools'), 'Read,Glob,Grep');
  } finally {
    await rm(graderDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('rejects with a clear error when the grader fails', async () => {
  const graderDir = await mkdtemp(join(tmpdir(), 'mr-grade-'));
  try {
    await assert.rejects(
      runGrader({ graderDir, prompt: 'Grade task.md.' }, FAILING_CLAUDE),
      // A regex on the message: the error says who failed and how.
      /The LLM grader failed \(exit code 1\)/,
    );
  } finally {
    await rm(graderDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

// The node:test timeout fails the test instead of letting it hang if the stop does not work.
test('rejects with a clear error when the grader times out', { timeout: 10_000 }, async () => {
  const graderDir = await mkdtemp(join(tmpdir(), 'mr-grade-'));
  try {
    await assert.rejects(
      // timeoutSeconds: 1 instead of the default, so that the test stays fast.
      runGrader({ graderDir, prompt: 'Grade task.md.', timeoutSeconds: 1 }, SLOW_CLAUDE),
      /The LLM grader timed out after 1 s/,
    );
  } finally {
    await rm(graderDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('rejects with a clear error when the grader writes no final reply', async () => {
  const graderDir = await mkdtemp(join(tmpdir(), 'mr-grade-'));
  try {
    await assert.rejects(
      runGrader({ graderDir, prompt: 'Grade task.md.' }, NO_RESULT_CLAUDE),
      /The LLM grader wrote no result event/,
    );
  } finally {
    await rm(graderDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
