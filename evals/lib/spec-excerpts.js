// Extracts excerpts of docs/spec.md for the LLM grader, so the grader
// reads the same rules as the skill author (single source of truth).

const SECTION_START = '## ';
const ITEM_START = '- **';
const CONTINUATION = '  ';
// After the identifier: the end of the bold text, or a space before a title.
const AFTER_ID = /^[* ]/;

/**
 * Returns a numbered section of the spec, from its heading up to the next
 * section heading (excluded).
 * @param {string} spec - The full content of the spec.
 * @param {string} number - The section number, for example '5'.
 * @returns {string} The section, with LF line endings and no trailing blank line.
 * @throws {Error} When the section does not exist.
 */
export function extractSection(spec, number) {
  const lines = toLines(spec);
  const start = lines.findIndex((line) => line.startsWith(`${SECTION_START}${number}. `));
  if (start === -1) {
    throw new Error(`Spec section ${number} not found.`);
  }

  const next = lines.findIndex(
    (line, index) => index > start && line.startsWith(SECTION_START),
  );
  const end = next === -1 ? lines.length : next;
  return lines.slice(start, end).join('\n').trim();
}

/**
 * Returns one requirement of the spec (for example FR-007, EC-011 or SC-004):
 * its bullet line and the indented lines that continue it.
 * @param {string} spec - The full content of the spec.
 * @param {string} id - The exact identifier of the requirement.
 * @returns {string} The requirement, with LF line endings.
 * @throws {Error} When the requirement does not exist.
 */
export function extractItem(spec, id) {
  const lines = toLines(spec);
  const prefix = `${ITEM_START}${id}`;
  const start = lines.findIndex(
    (line) => line.startsWith(prefix) && AFTER_ID.test(line.slice(prefix.length)),
  );
  if (start === -1) {
    throw new Error(`Spec item ${id} not found.`);
  }

  const next = lines.findIndex(
    (line, index) => index > start && !line.startsWith(CONTINUATION),
  );
  const end = next === -1 ? lines.length : next;
  return lines.slice(start, end).join('\n');
}

/**
 * Splits a text into lines, whatever its line endings (LF or CRLF).
 * @param {string} text
 * @returns {string[]}
 */
function toLines(text) {
  return text.replace(/\r\n/g, '\n').split('\n');
}
