// Loads one eval case folder into a plain object for the runner.
import { access, readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseFrontMatter } from './front-matter.js';

const SCAFFOLD_SCRIPT = 'place-files.sh';
const FOLLOWUPS_FILE = 'followups.md';
const TURN_HEADING = /^## Turn \d+\s*$/;

/**
 * Loads an eval case from its folder.
 * @param {string} caseDir - Absolute path of the case folder.
 * @returns {Promise<{ name: string, options: object, prompt: string, graders: object[],
 *   scaffoldScript: string | null, followups: string[], gradersTurn2: object[] }>}
 */
export async function loadCase(caseDir) {
  const promptText = await readFile(join(caseDir, 'prompt.md'), 'utf8');
  const { data, body } = parseFrontMatter(promptText);

  return {
    name: basename(caseDir),
    options: data,
    prompt: body,
    graders: await loadGraders(join(caseDir, 'graders')),
    scaffoldScript: await findScaffoldScript(caseDir),
    followups: await loadFollowups(caseDir),
    gradersTurn2: await loadOptionalGraders(join(caseDir, 'graders-turn2')),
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

/**
 * Returns the path of the fixture script, or null when the case has none.
 * @param {string} caseDir - Absolute path of the case folder.
 * @returns {Promise<string | null>}
 */
async function findScaffoldScript(caseDir) {
  const scriptPath = join(caseDir, SCAFFOLD_SCRIPT);
  try {
    await access(scriptPath);
    return scriptPath;
  } catch (error) {
    // Only "file not found" means "no fixture"; any other error is real.
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Same as loadGraders, but returns an empty list when the folder is missing.
 * @param {string} gradersDir - Absolute path of the graders folder.
 * @returns {Promise<{ id: string, options: object, text: string }[]>}
 */
async function loadOptionalGraders(gradersDir) {
  try {
    // "return await" (not just "return") so that a rejection is caught here.
    return await loadGraders(gradersDir);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

/**
 * Reads the messages of turns 2, 3... from followups.md, in order.
 * @param {string} caseDir - Absolute path of the case folder.
 * @returns {Promise<string[]>} One message per "## Turn N" section.
 */
async function loadFollowups(caseDir) {
  let text;
  try {
    text = await readFile(join(caseDir, FOLLOWUPS_FILE), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const turns = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (TURN_HEADING.test(line)) {
      turns.push([]); // A heading starts a new turn.
    } else if (turns.length > 0) {
      turns[turns.length - 1].push(line); // Line of the current turn.
    } else if (line.trim() !== '') {
      // Text before any heading would be silently lost: fail loudly instead.
      throw new Error(
        `Text before the first "## Turn N" heading at line ${index + 1} of ${FOLLOWUPS_FILE}.`,
      );
    }
  }
  return turns.map((lines) => lines.join('\n').trim());
}
