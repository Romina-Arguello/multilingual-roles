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

test('runs claude headless in the workspace and parses its JSON Lines output', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'mr-agent-'));
  try {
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
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('passes the case options: available tools, pre-approved tools and max turns', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'mr-agent-'));
  try {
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
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
