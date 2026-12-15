// Tests for the files prepared for the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { filterProject } from './grader-input.js';

test('copies the final project without git data, the skill and AGENTS.md', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mr-filter-'));
  try {
    const source = join(root, 'project');
    const target = join(root, 'filtered');

    // A final project as runOnce saves it in a with_skill run.
    const files = [
      'index.html',
      'src/app.js',
      '.multilingual-roles.json', // The user's configuration: the grader needs it.
      'docs/AGENTS.md', // Only the AGENTS.md at the root is ours.
      '.git/HEAD',
      '.claude/skills/multilingual-roles/SKILL.md',
      'AGENTS.md',
    ];
    for (const file of files) {
      await mkdir(dirname(join(source, file)), { recursive: true });
      await writeFile(join(source, file), 'content');
    }

    await filterProject(source, target);

    // recursive lists files and folders; Windows separators are normalized.
    const copied = (await readdir(target, { recursive: true }))
      .map((path) => path.replaceAll('\\', '/'))
      .sort();
    assert.deepEqual(copied, [
      '.multilingual-roles.json',
      'docs',
      'docs/AGENTS.md',
      'index.html',
      'src',
      'src/app.js',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
