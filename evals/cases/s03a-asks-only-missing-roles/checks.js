// Deterministic checks of S03a: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { noChangeAfterTurn } from '../../lib/checks.js';

export const checks = {
  // The effect, not the means: the runner's snapshot after turn 1 (meta.json), whatever
  // tool the agent used (Write, Edit or Bash).
  '06-no-file-before-answer': (run) => noChangeAfterTurn(run.meta, 1),
};
