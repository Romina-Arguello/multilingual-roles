// Entry point of the script grader: node grade.js <results folder of one launch>
// For each run-N folder, runs the deterministic checks of its case and writes
// script-grading.json. Assertions with passed: null are left to the LLM grader.
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadCase } from './lib/case-loader.js';
import { gradeRun, loadCaseChecks } from './lib/grading.js';

const CASES_DIR = join(import.meta.dirname, 'cases');
const OUTPUT_FILE = 'script-grading.json';

/**
 * Grades every run of one launch folder, one run at a time.
 * @param {string[]} args - The words after "node grade.js".
 */
async function main(args) {
  if (args.length !== 1) {
    throw new Error('Usage: node grade.js <results folder>, e.g. results/2026-12-15T10-00-00');
  }
  const [resultsDir] = args;
  // Map: one loaded case per case name, so a case is loaded once for all its runs.
  const loadedCases = new Map();
  let failures = 0;

  for (const { caseName, runDir } of await listRuns(resultsDir)) {
    try {
      const results = await gradeOne(caseName, runDir, loadedCases);
      // null, 2: indented JSON, readable by a human and in a Git diff.
      await writeFile(join(runDir, OUTPUT_FILE), `${JSON.stringify({ expectations: results }, null, 2)}\n`);
      console.log(`${runDir}\n  ${summarize(results)}`);
    } catch (error) {
      // One broken run (e.g. an old meta.json) must not stop the others: report and go on.
      failures += 1;
      console.error(`${runDir}\n  ERROR: ${error.message}`);
    }
  }
  if (failures > 0) process.exitCode = 1;
}

/**
 * Lists the run folders of a launch: <resultsDir>/<case>/<config>/run-N.
 * @param {string} resultsDir
 * @returns {Promise<{ caseName: string, runDir: string }[]>} Sorted by case, config, run.
 */
async function listRuns(resultsDir) {
  const runs = [];
  for (const caseName of await subfolders(resultsDir)) {
    for (const config of await subfolders(join(resultsDir, caseName))) {
      for (const run of await subfolders(join(resultsDir, caseName, config))) {
        runs.push({ caseName, runDir: join(resultsDir, caseName, config, run) });
      }
    }
  }
  return runs;
}

/**
 * Names of the folders directly inside a folder, sorted.
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
async function subfolders(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

/**
 * Grades one run folder with the checks of its case.
 * @param {string} caseName - The case folder name, e.g. s16-no-question-without-artifact.
 * @param {string} runDir
 * @param {Map<string, { loadedCase: object, caseChecks: object }>} loadedCases - Cache.
 */
async function gradeOne(caseName, runDir, loadedCases) {
  if (!loadedCases.has(caseName)) {
    const caseDir = join(CASES_DIR, caseName);
    const loadedCase = await loadCase(caseDir);
    const caseChecks = await loadCaseChecks(caseDir, loadedCase);
    loadedCases.set(caseName, { loadedCase, caseChecks });
  }
  const { loadedCase, caseChecks } = loadedCases.get(caseName);
  return gradeRun({ loadedCase, caseChecks, runDir });
}

/**
 * One readable line about the script verdicts of a run.
 * @param {{ passed: boolean | null }[]} results
 * @returns {string}
 */
function summarize(results) {
  const count = (value) => results.filter((result) => result.passed === value).length;
  return `script: ${count(true)} passed, ${count(false)} failed; LLM grader: ${count(null)} left`;
}

// Top-level await, as in run.js.
try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
