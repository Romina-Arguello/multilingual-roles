// Reads the Git state of one test project: shared by the runner (snapshots after each
// turn) and the deterministic checks (verdicts).
import { execFile } from 'node:child_process';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Returns a git function bound to the repository of projectDir only.
 * --git-dir and --work-tree: Git never searches the parent folders for another .git
 * (our project/ folders live inside the skill repository, in evals/results/).
 * @param {string} projectDir - A test project (with its .git).
 * @returns {(args: string[]) => Promise<{ stdout: string, stderr: string }>}
 */
export function gitIn(projectDir) {
  // resolve: an absolute path. A relative one would be applied twice: Git starts in cwd,
  // then reads --git-dir from there ("project/results/.../project/.git").
  const absoluteDir = resolve(projectDir);
  const location = [`--git-dir=${join(absoluteDir, '.git')}`, `--work-tree=${absoluteDir}`];
  return (args) => run('git', [...location, ...args], { cwd: absoluteDir });
}

/**
 * Lists the commits made after the root commit (the runner's "chore: initial fixture").
 * @param {(args: string[]) => Promise<{ stdout: string }>} git - From gitIn.
 * @param {{ diffFilter?: string, file?: string }} [filter] - diffFilter: Git letters such
 *   as "AM" (Added, Modified); file: keep only the commits that touch this file.
 * @returns {Promise<string[]>} One "short-hash subject" line per commit, newest first.
 */
export async function commitsSinceRoot(git, { diffFilter, file } = {}) {
  // The root commit (no parent) is unique: safer than searching its message.
  const { stdout: root } = await git(['rev-list', '--max-parents=0', 'HEAD']);
  // root..HEAD: the commits reachable from HEAD but not from the root, i.e. after it.
  // %h = short hash, %s = subject (first line of the commit message).
  const args = ['log', '--format=%h %s'];
  if (diffFilter !== undefined) args.push(`--diff-filter=${diffFilter}`);
  args.push(`${root.trim()}..HEAD`);
  // "--" separates the options from the paths (pathspec).
  if (file !== undefined) args.push('--', file);
  const { stdout: log } = await git(args);
  const lines = log.trim();
  return lines === '' ? [] : lines.split('\n');
}

/**
 * Describes everything that changed in the project since the runner's initial commit.
 * @param {string} projectDir - A test project (with its .git).
 * @returns {Promise<{ files: string[], commits: string[] }>} files: git status lines
 *   ("?? new.txt", " M changed.txt"...); commits: "short-hash subject" lines.
 */
export async function projectChanges(projectDir) {
  const git = gitIn(projectDir);
  // --porcelain: a stable format for programs (one "XY path" line per changed file).
  // --untracked-files=all: lists each new file, not only its folder ("src/" alone).
  const { stdout: status } = await git(['status', '--porcelain', '--untracked-files=all']);
  // trimEnd, not trim: the first line may start with a meaningful space (" M file").
  const lines = status.trimEnd();
  const files = lines === '' ? [] : lines.split('\n');
  const commits = await commitsSinceRoot(git);
  return { files, commits };
}
