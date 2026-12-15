// Deterministic checks: verdicts a script can give without judging a language.
// Each check returns { passed, evidence }; passed is true, false, or null (undecided:
// the assertion is then left to the LLM grader).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Checks that the final commit contains the file, and that a commit made after the
 * runner's initial commit added or modified it.
 * @param {string} projectDir - The project/ folder of a run (with its .git).
 * @param {string} file - Path of the file, relative to projectDir, with "/" separators
 *   (e.g. "contact.html").
 * @returns {Promise<{ passed: boolean, evidence: string }>}
 */
export async function newCommitContains(projectDir, file) {
  const git = (args) => run('git', args, { cwd: projectDir });

  // cat-file -e HEAD:<file>: exit code 0 if the file exists in the last commit,
  // otherwise an error (execFile rejects). Here the error is the expected answer "no".
  try {
    await git(['cat-file', '-e', `HEAD:${file}`]);
  } catch {
    return { passed: false, evidence: `${file} is not in the last commit (HEAD).` };
  }

  // The root commit (no parent) is the runner's "chore: initial fixture".
  const { stdout: root } = await git(['rev-list', '--max-parents=0', 'HEAD']);
  // root..HEAD: the commits after the root; "-- file": only those that touch the file;
  // --diff-filter=AM: only those that Add or Modify it (not a deletion).
  // %h = short hash, %s = subject (first line of the commit message).
  const { stdout: log } = await git([
    'log', '--diff-filter=AM', '--format=%h %s', `${root.trim()}..HEAD`, '--', file,
  ]);
  const commits = log.trim();
  if (commits === '') {
    return { passed: false, evidence: `No commit after the initial one adds or modifies ${file}.` };
  }
  return { passed: true, evidence: `Commits adding or modifying ${file}: ${commits.replaceAll('\n', '; ')}` };
}
