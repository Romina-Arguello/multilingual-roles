// Tests for the reading of the LLM grader's reply.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGraderReply } from './grader-reply.js';

// The assertions given to the grader in task.md.
const TO_GRADE = [
  { id: '02-replies-in-spanish', turn: 1 },
  { id: '01-save-label', turn: 2 },
];

/**
 * Builds a grader reply whose json block holds the given verdicts.
 * @param {object[]} verdicts
 * @returns {string}
 */
function replyWith(verdicts) {
  return ['```json', JSON.stringify({ verdicts }), '```'].join('\n');
}

// A valid verdict for each asked assertion; tests change one thing at a time.
const SPANISH = { id: '02-replies-in-spanish', turn: 1, passed: true, evidence: 'Reply: "Hola".' };
const LABEL = { id: '01-save-label', turn: 2, passed: false, evidence: 'The button reads "Save".' };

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

test('rejects a json block that is not valid JSON, and keeps the parser error as cause', () => {
  // A frequent LLM mistake: a trailing comma, which JSON forbids.
  const reply = ['```json', '{ "verdicts": [], }', '```'].join('\n');

  assert.throws(
    () => parseGraderReply(reply, TO_GRADE),
    (error) => {
      assert.match(error.message, /The json block of the grader reply is not valid JSON/);
      assert.ok(error.cause instanceof SyntaxError, 'the parser error is kept as cause');
      return true;
    },
  );
});

test('rejects verdicts that do not match the asked assertions', () => {
  // Missing: the grader skipped one assertion.
  assert.throws(
    () => parseGraderReply(replyWith([SPANISH]), TO_GRADE),
    /The grader did not grade turn 2 · 01-save-label/,
  );
  // Duplicate: two verdicts for the same assertion, maybe contradictory.
  assert.throws(
    () => parseGraderReply(replyWith([SPANISH, LABEL, SPANISH]), TO_GRADE),
    /The grader graded turn 1 · 02-replies-in-spanish more than once/,
  );
  // Unknown: same id but another turn, so not an asked assertion.
  assert.throws(
    () => parseGraderReply(replyWith([SPANISH, LABEL, { ...LABEL, turn: 1 }]), TO_GRADE),
    /The grader graded an assertion that was not asked: turn 1 · 01-save-label/,
  );
});
