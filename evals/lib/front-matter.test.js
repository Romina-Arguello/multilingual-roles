// Tests for the minimal front matter parser used by the eval runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontMatter } from './front-matter.js';

test('parses integers, strings and lists', () => {
  const text = [
    '---',
    'tags: [multilingual-roles, pilot]',
    'max_turns: 20',
    'name: s01',
    '---',
    '',
    'Respóndeme en español.',
  ].join('\n');

  const { data, body } = parseFrontMatter(text);

  assert.deepEqual(data, {
    tags: ['multilingual-roles', 'pilot'],
    max_turns: 20,
    name: 's01',
  });
  assert.equal(body, 'Respóndeme en español.');
});

test('accepts Windows line endings (CRLF)', () => {
  const text = '---\r\nmax_turns: 5\r\n---\r\n\r\nHola\r\n';
  const { data, body } = parseFrontMatter(text);
  assert.deepEqual(data, { max_turns: 5 });
  assert.equal(body, 'Hola');
});

test('returns empty data when there is no front matter', () => {
  const { data, body } = parseFrontMatter('Hola');
  assert.deepEqual(data, {});
  assert.equal(body, 'Hola');
});

test('rejects unsupported syntax instead of guessing', () => {
  const text = '---\ncontext:\n  scaffold_script: place-files.sh\n---\nHola';
  assert.throws(() => parseFrontMatter(text), /line 2/);
});

test('rejects an unclosed front matter block', () => {
  assert.throws(() => parseFrontMatter('---\nmax_turns: 5\nHola'), /not closed/);
});
