// Deterministic checks of S07: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { narrowSpaceBeforeExclamation } from '../../lib/checks.js';
import { readProjectFile } from '../../lib/grading.js';

export const checks = {
  // A script, not the LLM grader: U+202F and a normal space look the same to a reader.
  '03-narrow-space-before-exclamation': async (run) => {
    const html = await readProjectFile(run, 'product.html');
    // No page, no text: a sure "no", not an undecided verdict.
    if (html === undefined) return { passed: false, evidence: 'product.html does not exist.' };
    return narrowSpaceBeforeExclamation(html);
  },
};
