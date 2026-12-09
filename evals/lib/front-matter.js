// Minimal front matter parser for the eval runner.
// It supports only the flat subset that our cases use:
//   key: value
// where value is an integer, a plain string or a [list, of, strings].
// Any other YAML syntax throws an error, so a misread never goes unnoticed.

const DELIMITER = '---';
const KEY_VALUE = /^([a-z_][a-z0-9_]*):\s*(.*)$/;
const INTEGER = /^-?\d+$/;
const UNSUPPORTED_START = /^["'#|>{&*!-]/;

/**
 * Splits a Markdown text into its front matter data and its body.
 * @param {string} text - The full content of the file.
 * @returns {{ data: Record<string, number | string | string[]>, body: string }}
 */
export function parseFrontMatter(text) {
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  if (lines[0] !== DELIMITER) {
    return { data: {}, body: normalized.trim() };
  }

  const end = lines.indexOf(DELIMITER, 1);
  if (end === -1) {
    throw new Error('Front matter is not closed: missing the second "---" line.');
  }

  const data = {};
  for (let index = 1; index < end; index++) {
    const line = lines[index];
    if (line.trim() === '') continue;

    const lineNumber = index + 1;
    const match = KEY_VALUE.exec(line);
    if (match === null || match[2].trim() === '') {
      throw unsupported(lineNumber, line);
    }

    const [, key, rawValue] = match;
    data[key] = parseValue(rawValue.trim(), lineNumber, line);
  }

  const body = lines.slice(end + 1).join('\n').trim();
  return { data, body };
}

function parseValue(raw, lineNumber, line) {
  if (raw.startsWith('[') && raw.endsWith(']')) {
    const inner = raw.slice(1, -1).trim();
    return inner === '' ? [] : inner.split(',').map((item) => item.trim());
  }
  if (UNSUPPORTED_START.test(raw) || raw.includes(' #')) {
    throw unsupported(lineNumber, line);
  }
  if (INTEGER.test(raw)) {
    return Number(raw);
  }
  return raw;
}

function unsupported(lineNumber, line) {
  return new Error(`Unsupported front matter syntax at line ${lineNumber}: "${line}"`);
}
