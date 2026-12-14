// Tests for the workspace builder used by the eval runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { createWorkspace } from './workspace.js';

// execFile uses callbacks; promisify turns it into a function that returns a Promise.
const run = promisify(execFile);

test('creates a clean git repository with one initial commit', async () => {
  const workspace = await createWorkspace({ scaffoldScript: null }, { withSkill: false });
  try {
    // Outside the repository, so that no parent folder contaminates the run.
    assert.ok(workspace.startsWith(tmpdir()));

    const { stdout: log } = await run('git', ['log', '--oneline'], { cwd: workspace });
    assert.equal(log.trim().split('\n').length, 1);

    // Empty status: nothing is modified or untracked after the initial commit.
    const { stdout: status } = await run('git', ['status', '--porcelain'], { cwd: workspace });
    assert.equal(status, '');
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
