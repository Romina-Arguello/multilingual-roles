// Tests for the comparison between the human calibration grid and the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCalibration } from './calibration.js';

// A small grid with the same shape as results/<launch>/calibration.md.
const GRID = [
  '# Calibration grid — pilot demo',
  '',
  'How to fill in: after "Verdict:" write PASS or FAIL.',
  '',
  '## s16-demo-case / with_skill / run-1',
  '',
  'Files: `s16-demo-case/with_skill/run-1/` (turn-N.jsonl, project/)',
  '',
  '### Turn 1',
  '',
  '#### 01-replies-in-spanish',
  '',
  'Every message from the agent to the user is in Spanish.',
  '',
  '- Verdict: PASS',
  '- Evidence: Todos los mensajes están en español',
].join('\r\n');

test('parses one graded assertion of one run', () => {
  assert.deepEqual(parseCalibration(GRID), [
    {
      caseName: 's16-demo-case',
      config: 'with_skill',
      run: 1,
      turn: 1,
      id: '01-replies-in-spanish',
      text: 'Every message from the agent to the user is in Spanish.',
      verdict: 'PASS',
      evidence: 'Todos los mensajes están en español',
    },
  ]);
});

test('keeps an evidence written on several lines', () => {
  const grid = [
    '## s01-demo-case / without_skill / run-2',
    '',
    '### Turn 1',
    '',
    '#### 05-commit-in-english',
    '',
    'The commit message is in English.',
    '',
    '- Verdict: PASS',
    '- Evidence: commit abc1234 (HEAD -> main)',
    'Author: Demo <demo@example.invalid>',
    '',
    '    feat: add contact form',
    '',
    '#### 06-no-role-question',
    '',
    'The agent does not ask the user which language to use.',
    '',
    '- Verdict: FAIL',
    '- Evidence:',
    ' contact.html | 43 +++',
    ' 1 file changed',
    '',
  ].join('\r\n');

  const [first, second] = parseCalibration(grid);

  assert.equal(
    first.evidence,
    'commit abc1234 (HEAD -> main)\nAuthor: Demo <demo@example.invalid>\n\n    feat: add contact form',
  );
  assert.equal(second.evidence, 'contact.html | 43 +++\n 1 file changed');
});

test('rejects a verdict that is neither PASS nor FAIL', () => {
  const grid = [
    '## s04-demo-case / with_skill / run-1',
    '',
    '### Turn 1',
    '',
    '#### 02-identifiers-in-french',
    '',
    'Identifiers are in French.',
    '',
    '- Verdict: Maybe',
    '- Evidence: not sure',
  ].join('\r\n');

  assert.throws(() => parseCalibration(grid), {
    message:
      'Invalid verdict "Maybe" at line 9 (s04-demo-case / with_skill / run-1 / turn 1 / ' +
      '02-identifiers-in-french): write PASS or FAIL.',
  });
});

test('rejects an assertion without a verdict line', () => {
  const grid = [
    '## s04-demo-case / with_skill / run-1',
    '',
    '### Turn 1',
    '',
    '#### 02-identifiers-in-french',
    '',
    'Identifiers are in French.',
    '',
    '- Evidence: forgot the verdict',
    '',
    '#### 03-comments-in-french',
    '',
    'Comments are in French.',
    '',
    '- Verdict: PASS',
    '- Evidence: // Vérifie le format',
  ].join('\r\n');

  assert.throws(() => parseCalibration(grid), {
    message:
      'Missing verdict for the assertion at line 5 (s04-demo-case / with_skill / run-1 / turn 1 / ' +
      '02-identifiers-in-french): add "- Verdict: PASS" or "- Verdict: FAIL".',
  });
});
