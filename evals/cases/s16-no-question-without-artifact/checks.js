// Deterministic checks of S16: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { noProjectChange } from '../../lib/checks.js';

export const checks = {
  // Single-turn case: the final project is the state after the only turn.
  '03-no-file-created': (run) => noProjectChange(run.projectDir),
};
