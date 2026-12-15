// Tests for the spec excerpts given to the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractSection } from './spec-excerpts.js';

// A small spec with the same shape as docs/spec.md.
const SPEC = [
  '# Specification: demo',
  '',
  '## 4. Functional Requirements',
  '',
  '- **FR-001**: First rule.',
  '',
  '## 5. Artifact Classification',
  '',
  'Each artifact is classified by its primary reader.',
  '',
  '## 6. Configuration',
  '',
  'Config text.',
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
