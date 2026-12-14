// Builds a fresh, isolated test project for one eval run.
import { execFile } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

// Fixed Git settings: the runner never depends on the user's own Git config.
const GIT_SETTINGS = [
  '-c', 'user.name=eval-runner',
  '-c', 'user.email=eval@example.invalid',
  '-c', 'commit.gpgsign=false',
];
const INITIAL_COMMIT_MESSAGE = 'chore: initial fixture';

/**
 * Creates the test project of one run in the system temp folder.
 * @param {{ scaffoldScript: string | null }} loadedCase - The case, from loadCase.
 * @param {{ withSkill: boolean }} options - The configuration of the run.
 * @returns {Promise<string>} Absolute path of the test project.
 */
export async function createWorkspace(loadedCase, options) {
  const workspace = await mkdtemp(join(tmpdir(), 'mr-run-'));
  if (loadedCase.scaffoldScript !== null) {
    await placeFixture(loadedCase.scaffoldScript, workspace);
  }
  await initRepository(workspace);
  return workspace;
}

/**
 * Runs the case's place-files.sh, which copies the fixture into the current folder.
 * @param {string} scriptPath - Absolute path of place-files.sh.
 * @param {string} workspace - Absolute path of the test project.
 */
async function placeFixture(scriptPath, workspace) {
  // Unix tools such as dirname only split paths on "/": convert Windows "\".
  const bashPath = scriptPath.replaceAll('\\', '/');
  await run('bash', [bashPath], { cwd: workspace });
}

/**
 * Turns the folder into a Git repository whose content is fully committed.
 * @param {string} workspace - Absolute path of the test project.
 */
async function initRepository(workspace) {
  const git = (args) => run('git', [...GIT_SETTINGS, ...args], { cwd: workspace });
  await git(['init', '--quiet', '--initial-branch=main']);
  await git(['add', '--all']);
  // --allow-empty: a case without fixture has no file to commit.
  await git(['commit', '--quiet', '--allow-empty', '-m', INITIAL_COMMIT_MESSAGE]);
}
