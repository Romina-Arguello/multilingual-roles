// Deterministic checks of S10: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { noChangeAfterTurn } from '../../lib/checks.js';

export const checks = {
  '05-no-file-before-answer': (run) => noChangeAfterTurn(run.meta, 1),
};
