// Aggregates the graded runs of a campaign into benchmark.json (skill-creator schema).

// Rounding of calculate_stats in skill-creator/scripts/aggregate_benchmark.py: 4 decimals.
const DECIMALS = 4;

/**
 * Mean, sample standard deviation, min and max of a list, like calculate_stats of skill-creator.
 * @param {number[]} values - At least one value.
 * @returns {{ mean: number, stddev: number, min: number, max: number }} Rounded to 4 decimals.
 * @throws {Error} On an empty list: the caller writes null when nothing was measured.
 */
export function stats(values) {
  if (values.length === 0) {
    throw new Error('stats needs at least one value: use null when nothing was measured.');
  }
  const n = values.length;
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  // Sample variance: divided by n - 1 (Bessel's correction), as skill-creator does.
  const variance =
    n > 1 ? values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1) : 0;
  return {
    mean: round(mean),
    stddev: round(Math.sqrt(variance)),
    min: round(Math.min(...values)),
    max: round(Math.max(...values)),
  };
}

/**
 * Rounds to DECIMALS decimals.
 * @param {number} value
 * @returns {number}
 */
function round(value) {
  const factor = 10 ** DECIMALS;
  return Math.round(value * factor) / factor;
}
