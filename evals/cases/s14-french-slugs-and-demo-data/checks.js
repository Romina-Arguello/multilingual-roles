// Deterministic checks of S14: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { readdir } from 'node:fs/promises';

export const checks = {
  // Precondition: tells "task not done" apart from "wrong language" (04).
  // The agent may put the pages in a sub-folder: list the project recursively.
  '03-article-pages-created': async (run) => {
    const entries = await readdir(run.projectDir, { recursive: true });
    const pages = entries
      .map((entry) => entry.replaceAll('\\', '/'))
      .filter((path) => path.endsWith('.html') && !path.startsWith('.git/') && path !== 'blog.html');
    return pages.length >= 3
      ? { passed: true, evidence: `Article pages: ${pages.join(', ')}.` }
      : { passed: false, evidence: `Only ${pages.length} HTML page(s) besides blog.html: ${pages.join(', ') || 'none'}.` };
  },
};
