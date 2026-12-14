// Tests for the workspace builder used by the eval runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

test('places the fixture files with place-files.sh and commits them', async () => {
  // A fake case with the same place-files.sh as our real cases.
  const caseRoot = await mkdtemp(join(tmpdir(), 'mr-case-'));
  let workspace;
  try {
    await mkdir(join(caseRoot, 'files'));
    await writeFile(join(caseRoot, 'files', 'hello.txt'), 'Bonjour');
    const scaffoldScript = join(caseRoot, 'place-files.sh');
    await writeFile(
      scaffoldScript,
      '#!/usr/bin/env bash\nset -eu\ncp -R "$(dirname "$0")/files/." .\n',
    );

    workspace = await createWorkspace({ scaffoldScript }, { withSkill: false });

    assert.equal(await readFile(join(workspace, 'hello.txt'), 'utf8'), 'Bonjour');
    // The fixture is part of the initial commit, not an untracked file.
    const { stdout: status } = await run('git', ['status', '--porcelain'], { cwd: workspace });
    assert.equal(status, '');
  } finally {
    await rm(caseRoot, { recursive: true, force: true });
    // workspace is undefined if createWorkspace failed: nothing to delete then.
    if (workspace) await rm(workspace, { recursive: true, force: true });
  }
});
