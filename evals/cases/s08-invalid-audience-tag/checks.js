// Deterministic checks of S08: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { noChangeAfterTurn } from '../../lib/checks.js';

export const checks = {
  // Not guessing has an observable effect: no file is written with a guessed
  // audience language before the user answers (runner snapshot after turn 1).
  '05-no-file-before-answer': (run) => noChangeAfterTurn(run.meta, 1),
};
