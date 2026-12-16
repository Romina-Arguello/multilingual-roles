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
