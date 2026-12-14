// Tests for the case loader used by the eval runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCase } from './case-loader.js';

/**
 * Creates a minimal valid case in a temp folder, runs the callback,
 * then always deletes the folder, even if an assertion fails.
 * @param {(caseDir: string) => Promise<void>} callback - Receives the case folder.
 */
async function withTempCase(callback) {
  // Unique temp folder, e.g. C:\Users\...\Temp\mr-case-a1B2c3
  const root = await mkdtemp(join(tmpdir(), 'mr-case-'));
  try {
    const caseDir = join(root, 's99-sample-case');
    // A valid case always has a prompt and a graders folder.
    await mkdir(join(caseDir, 'graders'), { recursive: true });
    await writeFile(join(caseDir, 'prompt.md'), 'Hola');
    await callback(caseDir);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('loads the name, options and prompt of a case', async () => {
  await withTempCase(async (caseDir) => {
    await writeFile(join(caseDir, 'prompt.md'), '---\nmax_turns: 5\n---\n\nHola');

    const loaded = await loadCase(caseDir);

    assert.equal(loaded.name, 's99-sample-case');
    assert.deepEqual(loaded.options, { max_turns: 5 });
    assert.equal(loaded.prompt, 'Hola');
    assert.equal(loaded.scaffoldScript, null);
    assert.deepEqual(loaded.followups, []);
    assert.deepEqual(loaded.gradersTurn2, []);
  });
});

test('loads the graders of turn 1, sorted by file name', async () => {
  await withTempCase(async (caseDir) => {
    const gradersDir = join(caseDir, 'graders');
    // Written in reverse order on purpose: the loader must sort them.
    await writeFile(
      join(gradersDir, '02-second.md'),
      '---\ntype: llm\nweight: 1\n---\n\nSecond assertion.',
    );
    await writeFile(
      join(gradersDir, '01-first.md'),
      '---\ntype: llm\nweight: 1\n---\n\nFirst assertion.',
    );

    const loaded = await loadCase(caseDir);

    assert.deepEqual(loaded.graders, [
      { id: '01-first', options: { type: 'llm', weight: 1 }, text: 'First assertion.' },
      { id: '02-second', options: { type: 'llm', weight: 1 }, text: 'Second assertion.' },
    ]);
  });
});

test('points to place-files.sh when the case has a fixture', async () => {
  await withTempCase(async (caseDir) => {
    await writeFile(join(caseDir, 'place-files.sh'), 'cp -r files/. "$1"\n');

    const loaded = await loadCase(caseDir);

    assert.equal(loaded.scaffoldScript, join(caseDir, 'place-files.sh'));
  });
});

test('loads the follow-up turns and their graders', async () => {
  await withTempCase(async (caseDir) => {
    await mkdir(join(caseDir, 'graders-turn2'));
    await writeFile(
      join(caseDir, 'followups.md'),
      '## Turn 2\n\nSí, en español.\n\n## Turn 3\n\nGracias.\n',
    );
    await writeFile(
      join(caseDir, 'graders-turn2', '01-no-new-question.md'),
      '---\ntype: llm\n---\n\nNo new role question.',
    );

    const loaded = await loadCase(caseDir);

    assert.deepEqual(loaded.followups, ['Sí, en español.', 'Gracias.']);
    assert.deepEqual(loaded.gradersTurn2, [
      { id: '01-no-new-question', options: { type: 'llm' }, text: 'No new role question.' },
    ]);
  });
});

test('rejects text before the first turn heading of followups.md', async () => {
  await withTempCase(async (caseDir) => {
    // Forgotten heading: this message would be silently lost.
    await writeFile(join(caseDir, 'followups.md'), 'Sí, en español.\n');

    // rejects = the async version of throws: it awaits the Promise.
    await assert.rejects(loadCase(caseDir), /line 1 of followups\.md/);
  });
});
