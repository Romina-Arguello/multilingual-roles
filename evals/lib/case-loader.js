// Loads one eval case folder into a plain object for the runner.
import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseFrontMatter } from './front-matter.js';

/**
 * Loads an eval case from its folder.
 * @param {string} caseDir - Absolute path of the case folder.
 * @returns {Promise<{ name: string, options: object, prompt: string, graders: object[] }>}
 */
export async function loadCase(caseDir) {
  const promptText = await readFile(join(caseDir, 'prompt.md'), 'utf8');
  const { data, body } = parseFrontMatter(promptText);

  return {
    name: basename(caseDir),
    options: data,
    prompt: body,
    graders: await loadGraders(join(caseDir, 'graders')),
  };
}

/**
 * Reads every Markdown grader of a folder, sorted by file name.
 * @param {string} gradersDir - Absolute path of the graders folder.
 * @returns {Promise<{ id: string, options: object, text: string }[]>}
 */
async function loadGraders(gradersDir) {
  // readdir does not guarantee any order: we sort to stay portable.
  const fileNames = (await readdir(gradersDir))
    .filter((fileName) => fileName.endsWith('.md'))
    .sort();

  const graders = [];
  for (const fileName of fileNames) {
    const text = await readFile(join(gradersDir, fileName), 'utf8');
    const { data, body } = parseFrontMatter(text);
    graders.push({ id: basename(fileName, '.md'), options: data, text: body });
  }
  return graders;
}
