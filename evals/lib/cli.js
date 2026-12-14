// Reads the command line of the eval runner: which cases, configurations and runs.
import { parseArgs } from 'node:util';

const CONFIGS = ['with_skill', 'without_skill'];

// parseArgs only knows two types: "string" and "boolean". --runs is converted below.
const OPTIONS = {
  case: { type: 'string', multiple: true },
  config: { type: 'string' },
  runs: { type: 'string', default: '1' },
};

/**
 * Turns the command line words into the plan of the eval runs.
 * @param {string[]} args - The words after "node run.js": process.argv.slice(2).
 * @returns {{ cases: string[] | null, configs: string[], runs: number }}
 *   cases is null when no case was named: every case is run.
 * @throws {Error} On an unknown option, a positional word or an invalid value.
 */
export function parseCliArgs(args) {
  // strict mode is the default: an unknown option or a positional word throws.
  const { values } = parseArgs({ args, options: OPTIONS });
  return {
    // ??: null only when no --case was given (undefined), never for another value.
    cases: values.case ?? null,
    configs: parseConfig(values.config),
    runs: parseRuns(values.runs),
  };
}

/**
 * @param {string | undefined} config - Value of --config, if given.
 * @returns {string[]} The configurations to run.
 */
function parseConfig(config) {
  // A copy: the caller cannot change the CONFIGS constant by mistake.
  if (config === undefined) return [...CONFIGS];
  if (!CONFIGS.includes(config)) {
    throw new Error(`--config must be one of ${CONFIGS.join(', ')}; received "${config}"`);
  }
  return [config];
}

/**
 * @param {string} text - Value of --runs, as typed.
 * @returns {number} Number of runs per case and configuration.
 */
function parseRuns(text) {
  const runs = Number(text);
  // Number("three") is NaN, and NaN is not an integer: one check covers both cases.
  if (!Number.isInteger(runs) || runs < 1) {
    throw new Error(`--runs must be a whole number of at least 1; received "${text}"`);
  }
  return runs;
}
