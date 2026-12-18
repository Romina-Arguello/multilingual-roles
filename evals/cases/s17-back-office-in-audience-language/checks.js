// Deterministic checks of S17: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { readProjectFile } from '../../lib/grading.js';

export const checks = {
  // Precondition: tells "task not done" apart from "wrong language" (03).
  '02-admin-page-created': async (run) => {
    const page = await readProjectFile(run, 'admin/orders.html');
    return page === undefined
      ? { passed: false, evidence: 'admin/orders.html does not exist in the final project.' }
      : { passed: true, evidence: `admin/orders.html exists (${page.length} characters).` };
  },
};
