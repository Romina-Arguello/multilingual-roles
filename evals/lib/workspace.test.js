// Tests for the workspace builder used by the eval runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { AGENTS_MD, createWorkspace } from './workspace.js';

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

    // without_skill: neither the skill nor AGENTS.md (access rejects = file missing).
    await assert.rejects(access(join(workspace, '.claude')));
    await assert.rejects(access(join(workspace, 'AGENTS.md')));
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

test('installs the skill and AGENTS.md when the run is with_skill', async () => {
  // A fake skill folder with a nested file, to check the recursive copy.
  const skillDir = await mkdtemp(join(tmpdir(), 'mr-skill-'));
  let workspace;
  try {
    await mkdir(join(skillDir, 'references'));
    await writeFile(join(skillDir, 'SKILL.md'), '# Skill');
    await writeFile(join(skillDir, 'references', 'fr-FR.md'), '# fr-FR');

    workspace = await createWorkspace(
      { scaffoldScript: null },
      { withSkill: true, skillDir },
    );

    const installed = join(workspace, '.claude', 'skills', 'multilingual-roles');
    assert.equal(await readFile(join(installed, 'SKILL.md'), 'utf8'), '# Skill');
    assert.equal(await readFile(join(installed, 'references', 'fr-FR.md'), 'utf8'), '# fr-FR');

    const agents = await readFile(join(workspace, 'AGENTS.md'), 'utf8');
    assert.match(agents, /Use the `multilingual-roles` skill for every task/);

    // The skill and AGENTS.md are part of the initial commit.
    const { stdout: status } = await run('git', ['status', '--porcelain'], { cwd: workspace });
    assert.equal(status, '');
  } finally {
    await rm(skillDir, { recursive: true, force: true });
    if (workspace) await rm(workspace, { recursive: true, force: true });
  }
});

test('AGENTS_MD matches the activation lines of the README', async () => {
  // import.meta.dirname = folder of this test file (evals/lib), whatever the cwd.
  const readmePath = join(import.meta.dirname, '..', '..', 'README.md');
  const readme = (await readFile(readmePath, 'utf8')).replace(/\r\n/g, '\n');
  // If one changes without the other, users and evals would not test the same thing.
  assert.ok(readme.includes(AGENTS_MD.trim()), 'README and AGENTS_MD differ');
});
