// Tests for the aggregation of the graded runs into benchmark.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stats } from './aggregate.js';

// Expected values computed with calculate_stats of skill-creator/scripts/aggregate_benchmark.py,
// so that our benchmark.json stays comparable with the official one.
test('computes the mean, sample standard deviation, min and max like skill-creator', () => {
  // The three pass rates of S03b with_skill: 1/6, 3/6 and 6/6, rounded as in grading.json.
  assert.deepEqual(stats([1, 0.5, 0.17]), { mean: 0.5567, stddev: 0.4179, min: 0.17, max: 1 });
  // Three durations in seconds (S15 with_skill).
  assert.deepEqual(stats([12.0, 11.8, 11.3]), { mean: 11.7, stddev: 0.3606, min: 11.3, max: 12 });
});

test('gives a standard deviation of 0 for a single value', () => {
  assert.deepEqual(stats([0.8]), { mean: 0.8, stddev: 0, min: 0.8, max: 0.8 });
});

test('rejects an empty list instead of inventing zeros', () => {
  assert.throws(() => stats([]), /stats needs at least one value/);
});
