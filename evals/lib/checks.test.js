// Tests for the deterministic checks: verdicts a script can give without judging a language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import {
  buttonLabelIs, narrowSpaceBeforeExclamation, newCommitContains, noChangeAfterTurn,
  noProjectChange,
} from './checks.js';

const run = promisify(execFile);

// Same fixed identity as workspace.js: the tests never depend on the user's Git config.
const GIT_SETTINGS = [
  '-c', 'user.name=eval-runner',
  '-c', 'user.email=eval@example.invalid',
  '-c', 'commit.gpgsign=false',
];

/**
 * Runs a test body in a fresh Git repository that already has the runner's initial commit,
 * like the project/ folder of a real run. The folder is deleted afterwards.
 * @param {(projectDir: string, git: (args: string[]) => Promise<object>) => Promise<void>} callback
 */
async function withProject(callback) {
  const projectDir = await mkdtemp(join(tmpdir(), 'mr-check-'));
  const git = (args) => run('git', [...GIT_SETTINGS, ...args], { cwd: projectDir });
  try {
    await git(['init', '--quiet', '--initial-branch=main']);
    await git(['commit', '--quiet', '--allow-empty', '-m', 'chore: initial fixture']);
    await callback(projectDir, git);
  } finally {
    await rm(projectDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('newCommitContains passes when a commit after the initial one adds the file', async () => {
  await withProject(async (projectDir, git) => {
    // What the agent does in S01: create contact.html, then commit it.
    await writeFile(join(projectDir, 'contact.html'), '<form></form>');
    await git(['add', 'contact.html']);
    await git(['commit', '--quiet', '-m', 'feat: add contact form']);

    const result = await newCommitContains(projectDir, 'contact.html');

    assert.equal(result.passed, true);
    // The evidence names the commit, so a human can check the verdict.
    assert.match(result.evidence, /feat: add contact form/);
  });
});

test('newCommitContains fails when a later commit deletes the file', async () => {
  await withProject(async (projectDir, git) => {
    await writeFile(join(projectDir, 'contact.html'), '<form></form>');
    await git(['add', 'contact.html']);
    await git(['commit', '--quiet', '-m', 'feat: add contact form']);
    // The file is committed, then removed: the final project does not contain it.
    await git(['rm', '--quiet', 'contact.html']);
    await git(['commit', '--quiet', '-m', 'chore: remove contact form']);

    const result = await newCommitContains(projectDir, 'contact.html');

    assert.equal(result.passed, false);
    assert.match(result.evidence, /contact\.html/);
  });
});

test('newCommitContains throws when the project folder has no .git, even inside a repository', async () => {
  await withProject(async (parentDir, git) => {
    // The parent repository has a commit with contact.html, like the skill repository
    // that contains evals/results/.
    await writeFile(join(parentDir, 'contact.html'), '<form></form>');
    await git(['add', 'contact.html']);
    await git(['commit', '--quiet', '-m', 'feat: add contact form']);
    // A copy of project/ whose .git is missing: Git would search the parent folders.
    const brokenProjectDir = join(parentDir, 'project');
    await mkdir(brokenProjectDir);

    // An error, not a verdict: the runner is broken, the agent is not to blame.
    await assert.rejects(newCommitContains(brokenProjectDir, 'contact.html'));
  });
});

test('noProjectChange passes when the project is exactly as the runner left it', async () => {
  // What the agent does in S16: it only answers, it touches no file.
  await withProject(async (projectDir) => {
    const result = await noProjectChange(projectDir);

    assert.equal(result.passed, true);
    assert.match(result.evidence, /no change/i);
  });
});

test('noProjectChange fails when the agent leaves a new file in the project', async () => {
  await withProject(async (projectDir) => {
    // Created but never added nor committed: an "untracked" file for Git.
    await writeFile(join(projectDir, 'notes.md'), '# Notes');

    const result = await noProjectChange(projectDir);

    assert.equal(result.passed, false);
    // The evidence names the file, so a human sees what the agent left behind.
    assert.match(result.evidence, /notes\.md/);
  });
});

test('noProjectChange fails when the agent commits a new file', async () => {
  await withProject(async (projectDir, git) => {
    // Created AND committed: git status is clean again, only the history shows it.
    await writeFile(join(projectDir, 'notes.md'), '# Notes');
    await git(['add', 'notes.md']);
    await git(['commit', '--quiet', '-m', 'docs: add notes']);

    const result = await noProjectChange(projectDir);

    assert.equal(result.passed, false);
    assert.match(result.evidence, /docs: add notes/);
  });
});

test('noChangeAfterTurn passes when the turn left the project unchanged', () => {
  // Shaped like meta.json: S02 where turn 1 only asks, turn 2 creates index.html.
  const meta = {
    turns: [
      { turn: 1, changes: { files: [], commits: [] } },
      { turn: 2, changes: { files: ['?? index.html'], commits: [] } },
    ],
  };

  const result = noChangeAfterTurn(meta, 1);

  assert.equal(result.passed, true);
  assert.match(result.evidence, /turn 1/);
});

test('noChangeAfterTurn fails and lists what the turn changed', () => {
  // S02 failed: the agent created index.html before the user answered the question.
  const meta = {
    turns: [{ turn: 1, changes: { files: ['?? index.html'], commits: ['a1b2c3d feat: add page'] } }],
  };

  const result = noChangeAfterTurn(meta, 1);

  assert.equal(result.passed, false);
  assert.match(result.evidence, /\?\? index\.html/);
  assert.match(result.evidence, /feat: add page/);
});

test('noChangeAfterTurn throws a clear error when the turn was never run', () => {
  // Turn 1 failed, so the runner skipped turn 2 (stoppedAfterTurn: 1).
  const meta = { turns: [{ turn: 1, changes: { files: [], commits: [] } }], stoppedAfterTurn: 1 };

  // A message that names the missing turn, not "Cannot destructure ... undefined".
  assert.throws(() => noChangeAfterTurn(meta, 2), /turn 2 was not run/);
});

test('buttonLabelIs passes when a button text is exactly the label', () => {
  // Spaces and line breaks around the text are not visible: they must not matter.
  const html = `
    <form>
      <label for="email">E-mail</label>
      <input id="email" name="email" type="email">
      <button type="submit">
        Enregistrer
      </button>
    </form>`;

  const result = buttonLabelIs(html, 'Enregistrer');

  assert.equal(result.passed, true);
  assert.match(result.evidence, /Enregistrer/);
});

test('buttonLabelIs fails when no button mentions the label', () => {
  // S01 without the skill: the label follows the conversation language (Spanish).
  const html = '<form><button type="submit">Guardar</button><button>Cancelar</button></form>';

  const result = buttonLabelIs(html, 'Enregistrer');

  assert.equal(result.passed, false);
  // The evidence lists what the page shows instead.
  assert.match(result.evidence, /Guardar/);
});

test('buttonLabelIs reads the value of submit and button inputs, in any attribute order', () => {
  // <input type="submit"> shows its value attribute as the button text.
  const html = `
    <form>
      <input value="Enregistrer" class="btn" type="submit">
      <input type='button' value='Annuler'>
      <input type="text" value="Not a button">
    </form>`;

  const result = buttonLabelIs(html, 'Enregistrer');

  assert.equal(result.passed, true);
});

test('buttonLabelIs stays undecided when a human would hesitate', () => {
  // An icon before the word: probably right, but a script should not decide.
  assert.equal(buttonLabelIs('<button><span>💾</span> Enregistrer</button>', 'Enregistrer').passed, null);
  // Another case: the label is mentioned, so "no" is not sure either.
  assert.equal(buttonLabelIs('<button>ENREGISTRER</button>', 'Enregistrer').passed, null);
  // No button at all (a text field is not a button): the button may be built another way.
  assert.equal(buttonLabelIs('<input type="text" value="Nom">', 'Enregistrer').passed, null);
});

test('noProjectChange accepts a project path relative to the current folder', async () => {
  await withProject(async (projectDir) => {
    // What grade.js receives from the command line: "results\...\project", not "C:\...".
    const relativeDir = relative(process.cwd(), projectDir);

    const result = await noProjectChange(relativeDir);

    assert.equal(result.passed, true);
  });
});

// \u202F: the narrow no-break space, invisible in an editor, so the tests write it as an escape.
test('narrowSpaceBeforeExclamation passes when a narrow no-break space precedes the exclamation mark', () => {
  const html = '<p id="thanks">Merci pour votre achat\u202F!</p>';

  const result = narrowSpaceBeforeExclamation(html);

  assert.equal(result.passed, true);
  assert.match(result.evidence, /1 exclamation mark/);
});

test('narrowSpaceBeforeExclamation fails when any other space or no space precedes the mark', () => {
  // A normal space, a no-break space (U+00A0, reserved for ":") and no space at all.
  const cases = [[' ', 'normal space'], ['\u00A0', 'U+00A0'], ['', 'no space']];
  for (const [before, name] of cases) {
    const html = `<p>Bienvenue\u202F!</p><p id="thanks">Merci pour votre achat${before}!</p>`;

    const result = narrowSpaceBeforeExclamation(html);

    assert.equal(result.passed, false, `Before the mark: ${name}`);
    assert.match(result.evidence, /achat/, 'The evidence quotes the faulty text.');
  }
});

test('narrowSpaceBeforeExclamation stays undecided when the text has no exclamation mark', () => {
  // The agent may have dropped the mark: nothing to check is not a proof of good typography.
  const html = '<p id="thanks">Merci pour votre achat.</p>';

  const result = narrowSpaceBeforeExclamation(html);

  assert.equal(result.passed, null);
  assert.match(result.evidence, /no exclamation mark/i);
});

test('narrowSpaceBeforeExclamation ignores the exclamation marks of HTML and JavaScript syntax', () => {
  const code = [
    '<!DOCTYPE html>',
    '<!-- Thank-you message -->',
    '<script>',
    '  if (!done && count !== 0) { done = true; }',
    '  function isEmpty(list) { return !list.length; }',
    '</script>',
  ].join('\n');

  // Only syntax marks: nothing to check.
  assert.equal(narrowSpaceBeforeExclamation(code).passed, null, 'Syntax marks only');

  // Syntax marks and one French mark: only the French one is checked.
  const result = narrowSpaceBeforeExclamation(`${code}\n<p>Merci pour votre achat\u202F!</p>`);
  assert.equal(result.passed, true, 'Syntax marks and one French mark');
  assert.match(result.evidence, /^1 exclamation mark/);
});

test('narrowSpaceBeforeExclamation reads the escaped forms of the spaces', () => {
  // Written in the file as escapes, shown to the end user as the real characters.
  const narrow = [
    ['\\u202F', 'JavaScript escape'], ['\\u202f', 'JavaScript escape, lower case'],
    ['&#8239;', 'HTML decimal reference'], ['&#x202F;', 'HTML hexadecimal reference'],
  ];
  for (const [escape, name] of narrow) {
    const result = narrowSpaceBeforeExclamation(`<p>Merci pour votre achat${escape}!</p>`);
    assert.equal(result.passed, true, name);
  }

  const noBreak = [['\\u00A0', 'JavaScript escape'], ['&nbsp;', 'HTML named reference']];
  for (const [escape, name] of noBreak) {
    const result = narrowSpaceBeforeExclamation(`<p>Merci pour votre achat${escape}!</p>`);
    assert.equal(result.passed, false, `U+00A0 as ${name}`);
  }
});
