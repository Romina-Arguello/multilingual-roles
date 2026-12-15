// Deterministic checks: verdicts a script can give without judging a language.
// Each check returns { passed, evidence }; passed is true, false, or null (undecided:
// the assertion is then left to the LLM grader).
import { commitsSinceRoot, gitIn, projectChanges } from './git-project.js';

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
  // A committed file leaves git status clean: only the history shows it, hence both lists.
  const { files, commits } = await projectChanges(projectDir);
  if (files.length > 0) {
    return { passed: false, evidence: `Changed files: ${files.join('; ')}` };
  }
  if (commits.length > 0) {
    return { passed: false, evidence: `New commits: ${commits.join('; ')}` };
  }
  return { passed: true, evidence: 'No change since the initial commit.' };
}
