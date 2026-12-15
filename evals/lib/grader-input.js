// Prepares the files given to the LLM grader. The grader is blind: it must not
// learn which configuration (with_skill or without_skill) produced the run.
import { cp } from 'node:fs/promises';
import { relative } from 'node:path';

// Paths relative to the project root. .git holds the "chore: initial fixture"
// commit, which contains the skill in with_skill runs; .claude/ and the root
// AGENTS.md were placed by the runner, not written by the agent.
const HIDDEN_PATHS = new Set(['.git', '.claude', 'AGENTS.md']);

/**
 * Copies the final project of a run without the files that reveal its configuration.
 * @param {string} source - The project/ folder of a run.
 * @param {string} target - The folder to create for the grader.
 * @returns {Promise<void>}
 */
export async function filterProject(source, target) {
  await cp(source, target, {
    recursive: true,
    // Called for every file and folder; returning false for a folder skips its content.
    filter: (path) => !HIDDEN_PATHS.has(relative(source, path)),
  });
}
