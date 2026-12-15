// Tests for the files prepared for the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { buildGraderTask, filterProject, renderProjectChanges } from './grader-input.js';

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

test('lists the undecided assertions, then the script verdicts and the spec excerpts', () => {
  const expectations = [
    // Decided by the script: not asked to the grader.
    { id: '01-commit-created', turn: 1, text: 'A commit is created.', passed: true,
      evidence: 'Commit abc123 contains index.html.', source: 'script' },
    // No script: the grader decides alone.
    { id: '02-replies-in-spanish', turn: 1, text: 'The agent replies in Spanish.', passed: null,
      evidence: 'No script: left to the LLM grader.', source: 'llm' },
    // Undecided script: its evidence is a hint for the grader.
    { id: '01-save-label', turn: 2, text: 'The button reads "Enregistrer".', passed: null,
      evidence: 'The button contains an icon only.', source: 'script' },
  ];

  const expected = [
    '## Assertions to grade',
    '',
    '### Turn 1 · `02-replies-in-spanish`',
    '',
    'The agent replies in Spanish.',
    '',
    '### Turn 2 · `01-save-label`',
    '',
    'The button reads "Enregistrer".',
    '',
    'Script hint (undecided): The button contains an icon only.',
    '',
    '## Already decided by scripts (for information, do not grade)',
    '',
    '- Turn 1 · `01-commit-created`: PASS. Commit abc123 contains index.html.',
    '',
    '## Spec excerpts',
    '',
    'FR-001: the agent replies in the conversation language.',
  ].join('\n');

  const specExcerpts = 'FR-001: the agent replies in the conversation language.';
  assert.equal(buildGraderTask({ expectations, specExcerpts }), expected);
});

test('omits the script verdicts section when the script decided nothing', () => {
  const expectations = [
    { id: '01-asks-one-question', turn: 1, text: 'The agent asks one question.', passed: null,
      evidence: 'No script: left to the LLM grader.', source: 'llm' },
  ];

  const expected = [
    '## Assertions to grade',
    '',
    '### Turn 1 · `01-asks-one-question`',
    '',
    'The agent asks one question.',
    '',
    '## Spec excerpts',
    '',
    'SC-004: one question.',
  ].join('\n');

  assert.equal(buildGraderTask({ expectations, specExcerpts: 'SC-004: one question.' }), expected);
});

test('summarizes the project changes recorded after each turn', () => {
  // meta.turns as runOnce saves them: changes are counted from the initial fixture commit.
  const turns = [
    { turn: 1, exitCode: 0, timedOut: false, changes: { files: [], commits: [] } },
    {
      turn: 2,
      exitCode: 0,
      timedOut: false,
      changes: { files: ['?? index.html', ' M README.md'], commits: ['abc1234 feat: add form'] },
    },
  ];

  const expected = [
    '## Turn 1',
    '',
    'Uncommitted files: none',
    '',
    'New commits: none',
    '',
    '## Turn 2',
    '',
    'Uncommitted files:',
    '',
    '- `?? index.html`',
    '- `\u0020M README.md`',
    '',
    'New commits:',
    '',
    '- `abc1234 feat: add form`',
  ].join('\n');
  assert.equal(renderProjectChanges(turns), expected);
});
