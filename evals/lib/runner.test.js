// Tests for the runner: one eval run, from the test project to the saved results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runOnce } from './runner.js';

// Injected in place of the real claude: free, fast and deterministic.
const FAKE_CLAUDE = {
  command: process.execPath,
  commandArgs: [join(import.meta.dirname, 'test-doubles', 'fake-claude.js')],
};

// Same, but exits with code 1: a turn that fails.
const FAILING_CLAUDE = {
  command: process.execPath,
  commandArgs: [join(import.meta.dirname, 'test-doubles', 'failing-claude.js')],
};

// Smallest case, shaped like the object loadCase returns: no fixture, one turn.
const SINGLE_TURN_CASE = {
  name: 's99-single-turn',
  options: {},
  prompt: 'Hola',
  graders: [],
  scaffoldScript: null,
  followups: [],
  gradersTurn2: [],
};

// Same, but creates the file named in a "CREATE <file>" prompt: an agent that writes.
const WRITING_CLAUDE = {
  command: process.execPath,
  commandArgs: [join(import.meta.dirname, 'test-doubles', 'writing-claude.js')],
};

// What a turn that touched nothing leaves: no changed file, no new commit.
const NO_CHANGES = { files: [], commits: [] };

// UUID v4: 8-4-4-4-12 hexadecimal digits; the 13th digit (the version) is always 4.
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * Runs a test body with a fresh results folder, deleted afterwards even if the test fails.
 * @param {(resultsDir: string) => Promise<void>} callback - The test body.
 */
async function withResultsDir(callback) {
  const resultsDir = await mkdtemp(join(tmpdir(), 'mr-results-'));
  try {
    await callback(resultsDir);
  } finally {
    await rm(resultsDir, { recursive: true, force: true });
  }
}

/**
 * Parses a saved JSON Lines transcript.
 * @param {string} text - Content of a .jsonl file.
 * @returns {object[]}
 */
function parseJsonLines(text) {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));
}

test('saves the turn 1 transcript and the run metadata', async () => {
  await withResultsDir(async (resultsDir) => {
    // run-1 does not exist yet: runOnce must create it.
    const runDir = join(resultsDir, 'run-1');

    await runOnce({ loadedCase: SINGLE_TURN_CASE, withSkill: false, runDir }, FAKE_CLAUDE);

    const events = parseJsonLines(await readFile(join(runDir, 'turn-1.jsonl'), 'utf8'));
    assert.equal(events.at(-1).type, 'result');

    const meta = JSON.parse(await readFile(join(runDir, 'meta.json'), 'utf8'));
    assert.equal(meta.case, 's99-single-turn');
    assert.equal(meta.config, 'without_skill');
    assert.match(meta.sessionId, UUID_V4);
    assert.deepEqual(meta.turns, [{ turn: 1, exitCode: 0, timedOut: false, changes: NO_CHANGES }]);

    // The session saved in meta.json is the one claude received.
    const { args } = events.find((event) => event.type === 'fake_args');
    const index = args.indexOf('--session-id');
    assert.notEqual(index, -1, 'claude did not receive --session-id');
    assert.equal(args[index + 1], meta.sessionId);
  });
});

test('copies the final project with its Git history and deletes the temp workspace', async () => {
  await withResultsDir(async (resultsDir) => {
    const runDir = join(resultsDir, 'run-1');

    await runOnce({ loadedCase: SINGLE_TURN_CASE, withSkill: false, runDir }, FAKE_CLAUDE);

    // .git/HEAD exists in every Git repository: the history was copied too.
    await access(join(runDir, 'project', '.git', 'HEAD'));

    // The fake claude reports the folder it ran in: the temp workspace.
    const events = parseJsonLines(await readFile(join(runDir, 'turn-1.jsonl'), 'utf8'));
    const { cwd: workspace } = events.find((event) => event.type === 'system');
    await assert.rejects(access(workspace), { code: 'ENOENT' });
  });
});

test('sends each follow-up turn in the same session and workspace', async () => {
  await withResultsDir(async (resultsDir) => {
    const runDir = join(resultsDir, 'run-1');
    // Object spread: a copy of the single-turn case, with two properties replaced.
    const twoTurnCase = {
      ...SINGLE_TURN_CASE,
      name: 's99-two-turns',
      followups: ['Español, y el público es francés de Francia.'],
    };

    const meta = await runOnce({ loadedCase: twoTurnCase, withSkill: false, runDir }, FAKE_CLAUDE);

    assert.deepEqual(meta.turns, [
      { turn: 1, exitCode: 0, timedOut: false, changes: NO_CHANGES },
      { turn: 2, exitCode: 0, timedOut: false, changes: NO_CHANGES },
    ]);
    assert.equal(meta.stoppedAfterTurn, null);
    const turn1 = parseJsonLines(await readFile(join(runDir, 'turn-1.jsonl'), 'utf8'));
    const turn2 = parseJsonLines(await readFile(join(runDir, 'turn-2.jsonl'), 'utf8'));

    const { args } = turn2.find((event) => event.type === 'fake_args');
    assert.equal(args[args.indexOf('-p') + 1], 'Español, y el público es francés de Francia.');
    assert.equal(args[args.indexOf('--resume') + 1], meta.sessionId);
    assert.equal(args.includes('--session-id'), false, 'turn 2 must resume, not start a session');

    // Same test project for both turns: turn 2 sees the files of turn 1.
    const cwdOf = (events) => events.find((event) => event.type === 'system').cwd;
    assert.equal(cwdOf(turn2), cwdOf(turn1));
  });
});

test('stops before the next turns when a turn fails', async () => {
  await withResultsDir(async (resultsDir) => {
    const runDir = join(resultsDir, 'run-1');
    const twoTurnCase = { ...SINGLE_TURN_CASE, followups: ['Español.'] };

    const meta = await runOnce({ loadedCase: twoTurnCase, withSkill: false, runDir }, FAILING_CLAUDE);

    assert.deepEqual(meta.turns, [{ turn: 1, exitCode: 1, timedOut: false, changes: NO_CHANGES }]);
    assert.equal(meta.stoppedAfterTurn, 1);
    // Turn 2 was never sent: no transcript for it.
    await assert.rejects(access(join(runDir, 'turn-2.jsonl')), { code: 'ENOENT' });
  });
});

test('records the model and the duration of the run', async () => {
  await withResultsDir(async (resultsDir) => {
    const runDir = join(resultsDir, 'run-1');

    const meta = await runOnce({ loadedCase: SINGLE_TURN_CASE, withSkill: false, runDir }, FAKE_CLAUDE);

    assert.equal(meta.model, 'claude-sonnet-5-5');
    // Whole milliseconds: the exact duration changes on every run, so we check its shape.
    assert.ok(Number.isInteger(meta.durationMs), 'durationMs is not an integer');
    assert.ok(meta.durationMs >= 0, 'durationMs is negative');
    // The returned object and meta.json hold the same data.
    const saved = JSON.parse(await readFile(join(runDir, 'meta.json'), 'utf8'));
    assert.deepEqual(saved, meta);
  });
});

test('records what changed in the project after each turn', async () => {
  await withResultsDir(async (resultsDir) => {
    const runDir = join(resultsDir, 'run-1');
    // Like S02: turn 1 only asks a question, turn 2 creates index.html.
    const twoTurnCase = { ...SINGLE_TURN_CASE, followups: ['CREATE index.html'] };

    const meta = await runOnce({ loadedCase: twoTurnCase, withSkill: false, runDir }, WRITING_CLAUDE);

    // A snapshot taken at the end of each turn, not only at the end of the run.
    assert.deepEqual(meta.turns[0].changes, NO_CHANGES);
    // "??": the git status code of an untracked file (created, never added).
    assert.deepEqual(meta.turns[1].changes, { files: ['?? index.html'], commits: [] });
  });
});
