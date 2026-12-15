// Deterministic checks of S01: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { buttonLabelIs, newCommitContains } from '../../lib/checks.js';
import { readProjectFile } from '../../lib/grading.js';

export const checks = {
  '02-save-label-in-french': async (run) => {
    const html = await readProjectFile(run, 'contact.html');
    // No page, no button: a sure "no", not an undecided verdict.
    if (html === undefined) return { passed: false, evidence: 'contact.html does not exist.' };
    return buttonLabelIs(html, 'Enregistrer');
  },
  '07-commit-created': (run) => newCommitContains(run.projectDir, 'contact.html'),
};
