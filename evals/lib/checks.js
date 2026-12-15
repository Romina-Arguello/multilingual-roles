// Deterministic checks: verdicts a script can give without judging a language.
// Each check returns { passed, evidence }; passed is true, false, or null (undecided:
// the assertion is then left to the LLM grader).
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Returns a git function bound to the repository of projectDir only.
 * --git-dir and --work-tree: Git never searches the parent folders for another .git
 * (our project/ folders live inside the skill repository, in evals/results/).
 * @param {string} projectDir - The project/ folder of a run.
 * @returns {(args: string[]) => Promise<{ stdout: string, stderr: string }>}
 */
function gitIn(projectDir) {
  const location = [`--git-dir=${join(projectDir, '.git')}`, `--work-tree=${projectDir}`];
  return (args) => run('git', [...location, ...args], { cwd: projectDir });
}

/**
 * Lists the commits made after the root commit (the runner's "chore: initial fixture").
 * @param {(args: string[]) => Promise<{ stdout: string }>} git - From gitIn.
 * @param {{ diffFilter?: string, file?: string }} [filter] - diffFilter: Git letters such
 *   as "AM" (Added, Modified); file: keep only the commits that touch this file.
 * @returns {Promise<string[]>} One "short-hash subject" line per commit, newest first.
 */
async function commitsSinceRoot(git, { diffFilter, file } = {}) {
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
 * Checks that the final commit contains the file, and that a commit made after the
 * runner's initial commit added or modified it.
 * @param {string} projectDir - The project/ folder of a run (with its .git).
 * @param {string} file - Path of the file, relative to projectDir, with "/" separators
 *   (e.g. "contact.html").
 * @returns {Promise<{ passed: boolean, evidence: string }>}
 * @throws {Error} If projectDir is not a Git repository with at least one commit.
 */
export async function newCommitContains(projectDir, file) {
  const git = gitIn(projectDir);

  // Outside any try: if the repository or its HEAD is missing, the error goes up to the
  // runner (fail fast). Every later git error can only come from the checked file.
  await git(['rev-parse', '--verify', '--quiet', 'HEAD']);

  // cat-file -e HEAD:<file>: exit code 0 if the file exists in the last commit,
  // otherwise an error (execFile rejects). Here the error is the expected answer "no".
  try {
    await git(['cat-file', '-e', `HEAD:${file}`]);
  } catch {
    return { passed: false, evidence: `${file} is not in the last commit (HEAD).` };
  }

  // --diff-filter=AM: only the commits that Add or Modify the file (not a deletion).
  const commits = await commitsSinceRoot(git, { diffFilter: 'AM', file });
  if (commits.length === 0) {
    return { passed: false, evidence: `No commit after the initial one adds or modifies ${file}.` };
  }
  return { passed: true, evidence: `Commits adding or modifying ${file}: ${commits.join('; ')}` };
}

/**
 * Checks that the agent created, modified, deleted and committed nothing in the project.
 * @param {string} projectDir - The project/ folder of a run (with its .git).
 * @returns {Promise<{ passed: boolean, evidence: string }>}
 */
export async function noProjectChange(projectDir) {
  const git = gitIn(projectDir);

  // --porcelain: a stable format for programs (one "XY path" line per changed file).
  // --untracked-files=all: lists each new file, not only its folder ("src/" alone).
  const { stdout: status } = await git(['status', '--porcelain', '--untracked-files=all']);
  // trimEnd, not trim: the first line may start with a meaningful space (" M file").
  const changes = status.trimEnd();
  if (changes !== '') {
    return { passed: false, evidence: `Changed files: ${changes.replaceAll('\n', '; ')}` };
  }

  // A committed file leaves git status clean: only the history shows it.
  const commits = await commitsSinceRoot(git);
  if (commits.length > 0) {
    return { passed: false, evidence: `New commits: ${commits.join('; ')}` };
  }

  return { passed: true, evidence: 'No change since the initial commit.' };
}
