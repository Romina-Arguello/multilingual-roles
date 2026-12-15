// Deterministic checks of S02: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/ and graders-turn2/).
import { noChangeAfterTurn } from '../../lib/checks.js';

export const checks = {
  // The effect, not the means: the runner's snapshot after turn 1 (meta.json), whatever
  // tool the agent used (Write, Edit or Bash).
  '06-no-file-before-answer': (run) => noChangeAfterTurn(run.meta, 1),
};

// No turn-2 assertion can be decided by a script: they all judge a language.
export const checksTurn2 = {};
