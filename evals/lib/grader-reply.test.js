// Tests for the reading of the LLM grader's reply.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGraderReply } from './grader-reply.js';

// The assertions given to the grader in task.md.
const TO_GRADE = [
  { id: '02-replies-in-spanish', turn: 1 },
  { id: '01-save-label', turn: 2 },
];

test('reads the verdicts from the json block of the reply', () => {
  const reply = [
    'I read the transcript and the project.',
    '',
    '```json',
    '{',
    '  "verdicts": [',
    '    { "id": "02-replies-in-spanish", "turn": 1, "passed": true, "evidence": "Reply: \\"Claro, aquí está\\"." },',
    '    { "id": "01-save-label", "turn": 2, "passed": false, "evidence": "The button reads \\"Save\\"." }',
    '  ],',
    '  "eval_feedback": "Assertion 01 could also check the title."',
    '}',
    '```',
  ].join('\n');

  assert.deepEqual(parseGraderReply(reply, TO_GRADE), {
    verdicts: [
      { id: '02-replies-in-spanish', turn: 1, passed: true, evidence: 'Reply: "Claro, aquí está".' },
      { id: '01-save-label', turn: 2, passed: false, evidence: 'The button reads "Save".' },
    ],
    eval_feedback: 'Assertion 01 could also check the title.',
  });
});

test('rejects a reply without a json block', () => {
  assert.throws(
    () => parseGraderReply('I could not open the project folder.', TO_GRADE),
    /The grader reply has no ```json block/,
  );
});
