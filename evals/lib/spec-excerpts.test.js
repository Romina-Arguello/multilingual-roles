// Tests for the spec excerpts given to the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excerptsFromRefs, extractItem, extractSection } from './spec-excerpts.js';

// A small spec with the same shape as docs/spec.md.
const SPEC = [
  '# Specification: demo',
  '',
  '## 4. Functional Requirements',
  '',
  '- **FR-001**: First rule,',
  '  on two lines.',
  '- **FR-002**: Second rule.',
  '',
  '## 5. Artifact Classification',
  '',
  'Each artifact is classified by its primary reader.',
  '',
  '## 6. Configuration',
  '',
  'Config text.',
  '- **EC-011 Same languages**: Edge text.',
].join('\r\n');

test('extracts a numbered section up to the next section', () => {
  assert.equal(
    extractSection(SPEC, '5'),
    '## 5. Artifact Classification\n\nEach artifact is classified by its primary reader.',
  );
});

test('rejects a section that does not exist', () => {
  assert.throws(() => extractSection(SPEC, '9'), /section 9/);
});

test('extracts a multi-line item up to the next item', () => {
  assert.equal(extractItem(SPEC, 'FR-001'), '- **FR-001**: First rule,\n  on two lines.');
});

test('extracts an item whose identifier is followed by a title', () => {
  assert.equal(extractItem(SPEC, 'EC-011'), '- **EC-011 Same languages**: Edge text.');
});

test('rejects an item that does not exist', () => {
  assert.throws(() => extractItem(SPEC, 'FR-099'), /FR-099/);
});

test('does not match an item by the start of its identifier', () => {
  assert.throws(() => extractItem(SPEC, 'FR-00'), /FR-00/);
});

test('joins the excerpts listed in a refs file, in order', () => {
  const refs = '§5\r\nFR-001\r\n\r\nEC-011\r\n';
  assert.equal(
    excerptsFromRefs(SPEC, refs),
    [
      extractSection(SPEC, '5'),
      extractItem(SPEC, 'FR-001'),
      extractItem(SPEC, 'EC-011'),
    ].join('\n\n'),
  );
});

test('rejects a refs file with no reference', () => {
  assert.throws(() => excerptsFromRefs(SPEC, '\r\n  \r\n'), /no spec reference/);
});
