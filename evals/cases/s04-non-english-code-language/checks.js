// Deterministic checks of S04: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { newCommitContains } from '../../lib/checks.js';

export const checks = {
  '06-commit-created': (run) => newCommitContains(run.projectDir, 'validate.js'),
};
