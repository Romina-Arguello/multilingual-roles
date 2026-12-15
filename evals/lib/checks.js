// Deterministic checks: verdicts a script can give without judging a language.
// Each check returns { passed, evidence }; passed is true, false, or null (undecided:
// the assertion is then left to the LLM grader).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Checks that a commit made after the runner's initial commit contains the file.
 * @param {string} projectDir - The project/ folder of a run (with its .git).
 * @param {string} file - Path of the file, relative to projectDir (e.g. "contact.html").
 * @returns {Promise<{ passed: boolean, evidence: string }>}
 */
export async function newCommitContains(projectDir, file) {
  const git = (args) => run('git', args, { cwd: projectDir });
  // The root commit (no parent) is the runner's "chore: initial fixture".
  const { stdout: root } = await git(['rev-list', '--max-parents=0', 'HEAD']);
  // root..HEAD: the commits after the root; "-- file": only those that touch the file.
  // %h = short hash, %s = subject (first line of the commit message).
  const { stdout: log } = await git(['log', '--format=%h %s', `${root.trim()}..HEAD`, '--', file]);
  const commits = log.trim();
  if (commits === '') {
    return { passed: false, evidence: `No commit after the initial one touches ${file}.` };
  }
  return { passed: true, evidence: `Commits touching ${file}: ${commits.replaceAll('\n', '; ')}` };
}
