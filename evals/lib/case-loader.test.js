// Tests for the case loader used by the eval runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCase } from './case-loader.js';

test('loads the name, options and prompt of a case', async () => {
  // Unique temp folder, e.g. C:\Users\...\Temp\mr-case-a1B2c3
  const root = await mkdtemp(join(tmpdir(), 'mr-case-'));
  try {
    const caseDir = join(root, 's99-sample-case');
    // A valid case always has a graders folder (empty here).
    await mkdir(join(caseDir, 'graders'), { recursive: true });
    await writeFile(join(caseDir, 'prompt.md'), '---\nmax_turns: 5\n---\n\nHola');

    const loaded = await loadCase(caseDir);

    assert.equal(loaded.name, 's99-sample-case');
    assert.deepEqual(loaded.options, { max_turns: 5 });
    assert.equal(loaded.prompt, 'Hola');
    assert.equal(loaded.scaffoldScript, null);
    assert.deepEqual(loaded.followups, []);
    assert.deepEqual(loaded.gradersTurn2, []);
  } finally {
    // Always clean up, even if an assertion fails.
    await rm(root, { recursive: true, force: true });
  }
});

test('loads the graders of turn 1, sorted by file name', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mr-case-'));
  try {
    const caseDir = join(root, 's99-sample-case');
    const gradersDir = join(caseDir, 'graders');
    // recursive: also creates the missing parent folder (caseDir).
    await mkdir(gradersDir, { recursive: true });
    await writeFile(join(caseDir, 'prompt.md'), 'Hola');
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
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('points to place-files.sh when the case has a fixture', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mr-case-'));
  try {
    const caseDir = join(root, 's99-sample-case');
    await mkdir(join(caseDir, 'graders'), { recursive: true });
    await writeFile(join(caseDir, 'prompt.md'), 'Hola');
    await writeFile(join(caseDir, 'place-files.sh'), 'cp -r files/. "$1"\n');

    const loaded = await loadCase(caseDir);

    assert.equal(loaded.scaffoldScript, join(caseDir, 'place-files.sh'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('loads the follow-up turns and their graders', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mr-case-'));
  try {
    const caseDir = join(root, 's99-sample-case');
    await mkdir(join(caseDir, 'graders'), { recursive: true });
    await mkdir(join(caseDir, 'graders-turn2'));
    await writeFile(join(caseDir, 'prompt.md'), 'Hola');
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
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('rejects text before the first turn heading of followups.md', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mr-case-'));
  try {
    const caseDir = join(root, 's99-sample-case');
    await mkdir(join(caseDir, 'graders'), { recursive: true });
    await writeFile(join(caseDir, 'prompt.md'), 'Hola');
    // Forgotten heading: this message would be silently lost.
    await writeFile(join(caseDir, 'followups.md'), 'Sí, en español.\n');

    // rejects = the async version of throws: it awaits the Promise.
    await assert.rejects(loadCase(caseDir), /line 1 of followups\.md/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
