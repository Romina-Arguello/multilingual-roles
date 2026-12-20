// Entry point of the grader: node grade.js <results folder of one launch> [options]
// For each run-N folder: runs the deterministic checks of its case (script-grading.json),
// then asks the LLM grader to decide the assertions left at null (grading.json).
// --script-only: scripts only, no LLM grader, no quota spent.
// --grader-command <file.js>: runs this file with node instead of claude (trials with a fake).
// --missing-only: grades only the runs without grading.json (e.g. after an error).
import { access, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadCase } from './lib/case-loader.js';
import { gradeWithLlm } from './lib/grader.js';
import { gradeRun, loadCaseChecks } from './lib/grading.js';
import { excerptsFromRefs } from './lib/spec-excerpts.js';

const CASES_DIR = join(import.meta.dirname, 'cases');
const INSTRUCTIONS_FILE = join(import.meta.dirname, 'grader', 'instructions.md');
const SPEC_FILE = join(import.meta.dirname, '..', 'docs', 'spec.md');
const SPEC_REFS_FILE = 'spec-refs.txt';
const SCRIPT_OUTPUT = 'script-grading.json';
const GRADING_OUTPUT = 'grading.json';
const GRADER_TRANSCRIPT = 'grader-transcript.jsonl';
const USAGE =
  'Usage: node grade.js <results folder> [--script-only | --missing-only] ' +
  '[--grader-command <file.js>], ' +
  'e.g. results/2026-12-15T10-00-00';

/**
 * Grades every run of one launch folder, one run at a time.
 * @param {string[]} args - The words after "node grade.js".
 */
async function main(args) {
  const { resultsDir, scriptOnly, missingOnly, graderCommand } = parseGradeArgs(args);
  // null: no LLM grader. Otherwise the inputs shared by every run, read once.
  const llm = scriptOnly
    ? null
    : {
        prompt: await readFile(INSTRUCTIONS_FILE, 'utf8'),
        spec: await readFile(SPEC_FILE, 'utf8'),
        launcher: toLauncher(graderCommand),
      };
  // Map: one loaded case per case name, so a case is loaded once for all its runs.
  const loadedCases = new Map();
  let failures = 0;
  let skipped = 0;

  for (const { caseName, runDir } of await listRuns(resultsDir)) {
    // Regrading only what is missing saves the quota already spent on the other runs.
    if (missingOnly && (await exists(join(runDir, GRADING_OUTPUT)))) {
      skipped += 1;
      continue;
    }
    try {
      const line = await gradeOne(caseName, runDir, loadedCases, llm);
      console.log(`${runDir}\n  ${line}`);
    } catch (error) {
      // One broken run (e.g. a malformed grader reply) must not stop the others.
      failures += 1;
      console.error(`${runDir}\n  ERROR: ${error.message}`);
    }
  }
  if (skipped > 0) console.log(`${skipped} run(s) skipped: already graded (--missing-only).`);
  if (failures > 0) process.exitCode = 1;
}

/**
 * Tells whether a file exists.
 * @param {string} path
 * @returns {Promise<boolean>}
 */
async function exists(path) {
  try {
    await access(path);
    return true;
  } catch (error) {
    // Only "no such file" means false; any other error (e.g. a permission) is rethrown.
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

/**
 * Reads the command line of grade.js.
 * @param {string[]} args
 * @returns {{ resultsDir: string, scriptOnly: boolean, missingOnly: boolean,
 *   graderCommand: string | undefined }}
 * @throws {Error} On an unknown option (strict), without exactly one results folder, or
 *   with both --script-only and --missing-only.
 */
function parseGradeArgs(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      'script-only': { type: 'boolean', default: false },
      'missing-only': { type: 'boolean', default: false },
      'grader-command': { type: 'string' },
    },
  });
  if (positionals.length !== 1) {
    throw new Error(USAGE);
  }
  // --script-only writes no grading.json, so "missing" would mean every run, every time.
  if (values['script-only'] && values['missing-only']) {
    throw new Error(`--script-only and --missing-only cannot be used together. ${USAGE}`);
  }
  return {
    resultsDir: positionals[0],
    scriptOnly: values['script-only'],
    missingOnly: values['missing-only'],
    graderCommand: values['grader-command'],
  };
}

/**
 * The launcher given to gradeWithLlm: the real claude by default, or a node script.
 * @param {string | undefined} graderCommand
 * @returns {{ command?: string, commandArgs?: string[] }}
 */
function toLauncher(graderCommand) {
  if (graderCommand === undefined) return {};
  // resolve: the grader runs in its mr-grade-xxxxxx folder, where a relative path breaks.
  return { command: process.execPath, commandArgs: [resolve(graderCommand)] };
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
 * Grades one run folder: scripts first, then the LLM grader unless llm is null.
 * @param {string} caseName - The case folder name, e.g. s16-no-question-without-artifact.
 * @param {string} runDir
 * @param {Map<string, object>} loadedCases - Cache of the loaded cases.
 * @param {{ prompt: string, spec: string, launcher: object } | null} llm
 * @returns {Promise<string>} One readable line about the run.
 */
async function gradeOne(caseName, runDir, loadedCases, llm) {
  const { loadedCase, caseChecks, specExcerpts } = await loadCaseOnce(caseName, loadedCases, llm);
  const scriptResults = await gradeRun({ loadedCase, caseChecks, runDir });
  await writeJson(join(runDir, SCRIPT_OUTPUT), { expectations: scriptResults });
  const scriptLine = summarizeScript(scriptResults);
  if (llm === null) return scriptLine;

  // A failed grading must not leave the files of an earlier one, which would be read
  // as this run's result. force: no error when they do not exist.
  await rm(join(runDir, GRADING_OUTPUT), { force: true });
  await rm(join(runDir, GRADER_TRANSCRIPT), { force: true });
  let graded;
  try {
    graded = await gradeWithLlm(
      { loadedCase, runDir, scriptResults, specExcerpts, prompt: llm.prompt },
      llm.launcher,
    );
  } catch (error) {
    // A malformed reply carries the grader's events: save them before failing the run,
    // so the reply that spent quota can still be read.
    if (error.events !== undefined) await writeTranscript(runDir, error.events);
    throw error;
  }
  const { grading, events, warnings } = graded;
  await writeJson(join(runDir, GRADING_OUTPUT), grading);
  await writeTranscript(runDir, events);
  const { passed, total, pass_rate: passRate } = grading.summary;
  // One line per warning, under the result of the run.
  const warningLines = warnings.map((warning) => `\n  warning: ${warning}`).join('');
  return `${scriptLine}\n  final: ${passed}/${total} passed (pass rate ${passRate})${warningLines}`;
}

/**
 * Saves the stream-json output of the grader, for audit and cost.
 * @param {string} runDir
 * @param {object[]} events - Empty when no grader was needed.
 */
async function writeTranscript(runDir, events) {
  // JSON Lines, like the turn-N.jsonl files.
  await writeFile(join(runDir, GRADER_TRANSCRIPT), events.map((event) => `${JSON.stringify(event)}\n`).join(''));
}

/**
 * Loads a case the first time it is needed, with its checks and, for the LLM grader,
 * its spec excerpts.
 * @param {string} caseName
 * @param {Map<string, object>} loadedCases - Cache, filled here.
 * @param {{ spec: string } | null} llm
 * @returns {Promise<{ loadedCase: object, caseChecks: object, specExcerpts: string | null }>}
 */
async function loadCaseOnce(caseName, loadedCases, llm) {
  if (!loadedCases.has(caseName)) {
    const caseDir = join(CASES_DIR, caseName);
    const loadedCase = await loadCase(caseDir);
    const caseChecks = await loadCaseChecks(caseDir, loadedCase);
    // Read only when needed: --script-only works even before a case has its refs file.
    const specExcerpts =
      llm === null
        ? null
        : excerptsFromRefs(llm.spec, await readFile(join(caseDir, SPEC_REFS_FILE), 'utf8'));
    loadedCases.set(caseName, { loadedCase, caseChecks, specExcerpts });
  }
  return loadedCases.get(caseName);
}

/**
 * Writes indented JSON (null, 2), readable by a human and in a Git diff.
 * @param {string} path
 * @param {object} value
 */
async function writeJson(path, value) {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * One readable line about the script verdicts of a run.
 * @param {{ passed: boolean | null }[]} results
 * @returns {string}
 */
function summarizeScript(results) {
  const count = (value) => results.filter((result) => result.passed === value).length;
  return `script: ${count(true)} passed, ${count(false)} failed; LLM grader: ${count(null)} left`;
}

// Top-level await, as in run.js.
try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
