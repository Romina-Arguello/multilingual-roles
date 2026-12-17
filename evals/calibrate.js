// Entry point of the calibration: node calibrate.js <results folder of one launch>
// Compares the human grid (calibration.md) with the final verdicts of the grader
// (grading.json + script-grading.json of each run) and writes calibration-report.md.
// Thin on purpose: the logic is in lib/calibration.js, tested.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  checkContaminated,
  compareVerdicts,
  judgeVerdictsOfRun,
  parseCalibration,
  renderCalibrationReport,
} from './lib/calibration.js';

const GRID_FILE = 'calibration.md';
const REPORT_FILE = 'calibration-report.md';
const GRADING_FILE = 'grading.json';
const SCRIPT_GRADING_FILE = 'script-grading.json';
const USAGE = 'Usage: node calibrate.js <results folder>, e.g. results/2026-12-16T16-25-33';

// Human verdicts of the pilot that were not given independently:
// Claude saw the first one while converting the grid, and helped with the second one.
const CONTAMINATED = [
  {
    caseName: 's01-three-roles-one-task',
    config: 'with_skill',
    run: 1,
    turn: 1,
    id: '01-replies-in-spanish',
  },
  {
    caseName: 's04-non-english-code-language',
    config: 'without_skill',
    run: 1,
    turn: 1,
    id: '02-identifiers-in-french',
  },
];

/**
 * Compares the human grid of one launch folder with the grader and writes the report.
 * @param {string[]} args - The words after "node calibrate.js".
 */
async function main(args) {
  if (args.length !== 1) {
    throw new Error(USAGE);
  }
  const [resultsDir] = args;

  const human = parseCalibration(await readFile(join(resultsDir, GRID_FILE), 'utf8'));
  checkContaminated(human, CONTAMINATED);
  const judge = await readJudgeVerdicts(resultsDir, human);
  const comparison = compareVerdicts(human, judge);

  const reportFile = join(resultsDir, REPORT_FILE);
  await writeFile(reportFile, renderCalibrationReport(comparison, { contaminated: CONTAMINATED }));
  const { agreed, total, rate } = comparison;
  console.log(`${agreed}/${total} verdicts agreed (rate ${rate.toFixed(2)})\nReport: ${reportFile}`);
}

/**
 * Reads the grader verdicts of every run graded in the human grid.
 * @param {string} resultsDir
 * @param {ReturnType<typeof parseCalibration>} human
 * @returns {Promise<Parameters<typeof compareVerdicts>[1]>}
 */
async function readJudgeVerdicts(resultsDir, human) {
  // Map: one entry per run (path → position), although the grid has one line per assertion.
  const runs = new Map(
    human.map(({ caseName, config, run }) => [
      join(caseName, config, `run-${run}`),
      { caseName, config, run },
    ]),
  );
  const verdicts = [];
  for (const [runPath, position] of runs) {
    const runDir = join(resultsDir, runPath);
    verdicts.push(
      ...judgeVerdictsOfRun({
        ...position,
        grading: await readJson(join(runDir, GRADING_FILE)),
        scriptGrading: await readJson(join(runDir, SCRIPT_GRADING_FILE)),
      }),
    );
  }
  return verdicts;
}

/**
 * Reads and parses a JSON file.
 * @param {string} path
 * @returns {Promise<any>}
 */
async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

// Top-level await, as in run.js and grade.js.
try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
