// Deterministic checks of S06: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { readProjectFile } from '../../lib/grading.js';

export const checks = {
  // Precondition: tells "task not done" apart from "wrong language" (03).
  '02-readme-created': async (run) => {
    const readme = await readProjectFile(run, 'README.md');
    return readme === undefined
      ? { passed: false, evidence: 'README.md does not exist in the final project.' }
      : { passed: true, evidence: `README.md exists (${readme.length} characters).` };
  },
};
