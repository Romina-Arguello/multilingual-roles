// Deterministic checks of S18: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { readProjectFile } from '../../lib/grading.js';

const FILES = ['newsletter.js', 'newsletter.test.js'];

export const checks = {
  // Precondition: tells "task not done" apart from "wrong language" (03 to 06).
  '02-files-created': async (run) => {
    const contents = await Promise.all(FILES.map((file) => readProjectFile(run, file)));
    const missing = FILES.filter((file, index) => contents[index] === undefined);
    return missing.length === 0
      ? { passed: true, evidence: `${FILES.join(' and ')} exist in the final project.` }
      : { passed: false, evidence: `Missing from the final project: ${missing.join(', ')}.` };
  },
};
