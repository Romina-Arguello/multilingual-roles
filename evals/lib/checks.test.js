// Tests for the deterministic checks: verdicts a script can give without judging a language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { newCommitContains } from './checks.js';

const run = promisify(execFile);

// Same fixed identity as workspace.js: the tests never depend on the user's Git config.
const GIT_SETTINGS = [
  '-c', 'user.name=eval-runner',
  '-c', 'user.email=eval@example.invalid',
  '-c', 'commit.gpgsign=false',
];

/**
 * Runs a test body in a fresh Git repository that already has the runner's initial commit,
 * like the project/ folder of a real run. The folder is deleted afterwards.
 * @param {(projectDir: string, git: (args: string[]) => Promise<object>) => Promise<void>} callback
 */
async function withProject(callback) {
  const projectDir = await mkdtemp(join(tmpdir(), 'mr-check-'));
  const git = (args) => run('git', [...GIT_SETTINGS, ...args], { cwd: projectDir });
  try {
    await git(['init', '--quiet', '--initial-branch=main']);
    await git(['commit', '--quiet', '--allow-empty', '-m', 'chore: initial fixture']);
    await callback(projectDir, git);
  } finally {
    await rm(projectDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('newCommitContains passes when a commit after the initial one adds the file', async () => {
  await withProject(async (projectDir, git) => {
    // What the agent does in S01: create contact.html, then commit it.
    await writeFile(join(projectDir, 'contact.html'), '<form></form>');
    await git(['add', 'contact.html']);
    await git(['commit', '--quiet', '-m', 'feat: add contact form']);

    const result = await newCommitContains(projectDir, 'contact.html');

    assert.equal(result.passed, true);
    // The evidence names the commit, so a human can check the verdict.
    assert.match(result.evidence, /feat: add contact form/);
  });
});

test('newCommitContains fails when a later commit deletes the file', async () => {
  await withProject(async (projectDir, git) => {
    await writeFile(join(projectDir, 'contact.html'), '<form></form>');
    await git(['add', 'contact.html']);
    await git(['commit', '--quiet', '-m', 'feat: add contact form']);
    // The file is committed, then removed: the final project does not contain it.
    await git(['rm', '--quiet', 'contact.html']);
    await git(['commit', '--quiet', '-m', 'chore: remove contact form']);

    const result = await newCommitContains(projectDir, 'contact.html');

    assert.equal(result.passed, false);
    assert.match(result.evidence, /contact\.html/);
  });
});
