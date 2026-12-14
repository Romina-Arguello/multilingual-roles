// Entry point of the eval runner: node run.js [--case <name>]... [--config <name>] [--runs <n>]
// Runs each case once per configuration and run number, one run at a time.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { loadCase } from './lib/case-loader.js';
import { parseCliArgs } from './lib/cli.js';
import { runOnce } from './lib/runner.js';

const CASES_DIR = join(import.meta.dirname, 'cases');
const RESULTS_DIR = join(import.meta.dirname, 'results');
// The skill as users install it: the folder that holds SKILL.md.
const SKILL_DIR = join(import.meta.dirname, '..', 'skills', 'multilingual-roles');

/**
 * Plans and runs every requested run, then prints a one-line summary per run.
 * @param {string[]} args - The words after "node run.js".
 */
async function main(args) {
  const { cases, configs, runs } = parseCliArgs(args);
  const caseNames = await resolveCaseNames(cases);
  // One folder per launch: two launches never overwrite each other.
  const resultsDir = join(RESULTS_DIR, timestamp());
  const total = caseNames.length * configs.length * runs;
  let done = 0;

  for (const caseName of caseNames) {
    const loadedCase = await loadCase(join(CASES_DIR, caseName));
    for (const config of configs) {
      for (let runNumber = 1; runNumber <= runs; runNumber += 1) {
        done += 1;
        const label = `${caseName}/${config}/run-${runNumber}`;
        console.log(`[${done}/${total}] ${label}…`);
        const meta = await runOnce({
          loadedCase,
          withSkill: config === 'with_skill',
          skillDir: SKILL_DIR,
          runDir: join(resultsDir, caseName, config, `run-${runNumber}`),
        });
        console.log(`  ${summarize(meta)}`);
      }
    }
  }
  console.log(`Results: ${resultsDir}`);
}

/**
 * Returns the case folders to run: the named ones, or every case folder.
 * @param {string[] | null} requested - Case names from --case, or null for all.
 * @returns {Promise<string[]>}
 * @throws {Error} When a requested case folder does not exist.
 */
async function resolveCaseNames(requested) {
  // withFileTypes: entries that know whether they are a file or a folder.
  const entries = await readdir(CASES_DIR, { withFileTypes: true });
  const available = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  if (requested === null) return available;
  const unknown = requested.filter((name) => !available.includes(name));
  if (unknown.length > 0) {
    throw new Error(`Unknown case: ${unknown.join(', ')}. Available: ${available.join(', ')}`);
  }
  return requested;
}

/**
 * Current UTC date and time, usable as a folder name on every system.
 * @returns {string} For example 2026-12-14T17-20-05 (":" is forbidden on Windows).
 */
function timestamp() {
  // toISOString: 2026-12-14T17:20:05.123Z; we keep the first 19 characters.
  return new Date().toISOString().slice(0, 19).replaceAll(':', '-');
}

/**
 * One readable line about a finished run.
 * @param {{ turns: object[], stoppedAfterTurn: number | null, durationMs: number }} meta
 * @returns {string}
 */
function summarize(meta) {
  const turns = meta.turns
    .map(({ turn, exitCode, timedOut }) => `turn ${turn}: ${timedOut ? 'timeout' : `exit ${exitCode}`}`)
    .join(', ');
  const stopped = meta.stoppedAfterTurn === null ? '' : ` (stopped after turn ${meta.stoppedAfterTurn})`;
  return `${turns}${stopped}, ${(meta.durationMs / 1000).toFixed(1)} s`;
}

// Top-level await: allowed in ES modules, the script waits for main to finish.
try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error);
  // exitCode instead of exit(): Node ends normally, after the error is written.
  process.exitCode = 1;
}
