// Extracts excerpts of docs/spec.md for the LLM grader, so the grader
// reads the same rules as the skill author (single source of truth).

const SECTION_START = '## ';

/**
 * Returns a numbered section of the spec, from its heading up to the next
 * section heading (excluded).
 * @param {string} spec - The full content of the spec.
 * @param {string} number - The section number, for example '5'.
 * @returns {string} The section, with LF line endings and no trailing blank line.
 * @throws {Error} When the section does not exist.
 */
export function extractSection(spec, number) {
  const lines = spec.replace(/\r\n/g, '\n').split('\n');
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
