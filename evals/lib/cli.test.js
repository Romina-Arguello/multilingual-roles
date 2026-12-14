// Tests for the command line of the eval runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCliArgs } from './cli.js';

test('defaults to every case, both configurations and one run', () => {
  assert.deepEqual(parseCliArgs([]), {
    // null: no case was named, so the runner takes every case folder.
    cases: null,
    configs: ['with_skill', 'without_skill'],
    runs: 1,
  });
});

test('reads repeated cases, one configuration and the number of runs', () => {
  const args = [
    '--case', 's01-three-roles-one-task',
    '--case', 's16-no-question-without-artifact',
    '--config', 'with_skill',
    '--runs', '3',
  ];

  assert.deepEqual(parseCliArgs(args), {
    cases: ['s01-three-roles-one-task', 's16-no-question-without-artifact'],
    configs: ['with_skill'],
    runs: 3,
  });
});

test('rejects a number of runs that is not a whole number of at least 1', () => {
  for (const runs of ['0', '1.5', 'three']) {
    assert.throws(() => parseCliArgs(['--runs', runs]), /--runs/);
  }
});

test('rejects an unknown configuration and an unknown option', () => {
  assert.throws(() => parseCliArgs(['--config', 'with-skill']), /--config/);
  // A typo such as --run (without "s") must stop the runner, not be ignored.
  assert.throws(() => parseCliArgs(['--run', '3']), { code: 'ERR_PARSE_ARGS_UNKNOWN_OPTION' });
});
