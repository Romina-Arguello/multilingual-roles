// Deterministic checks: verdicts a script can give without judging a language.
// Each check returns { passed, evidence }; passed is true, false, or null (undecided:
// the assertion is then left to the LLM grader).
import { commitsSinceRoot, gitIn, projectChanges } from './git-project.js';

/**
 * Checks that the final commit contains the file, and that a commit made after the
 * runner's initial commit added or modified it.
 * @param {string} projectDir - The project/ folder of a run (with its .git).
 * @param {string} file - Path of the file, relative to projectDir, with "/" separators
 *   (e.g. "contact.html").
 * @returns {Promise<{ passed: boolean, evidence: string }>}
 * @throws {Error} If projectDir is not a Git repository with at least one commit.
 */
export async function newCommitContains(projectDir, file) {
  const git = gitIn(projectDir);

  // Outside any try: if the repository or its HEAD is missing, the error goes up to the
  // runner (fail fast). Every later git error can only come from the checked file.
  await git(['rev-parse', '--verify', '--quiet', 'HEAD']);

  // cat-file -e HEAD:<file>: exit code 0 if the file exists in the last commit,
  // otherwise an error (execFile rejects). Here the error is the expected answer "no".
  try {
    await git(['cat-file', '-e', `HEAD:${file}`]);
  } catch {
    return { passed: false, evidence: `${file} is not in the last commit (HEAD).` };
  }

  // --diff-filter=AM: only the commits that Add or Modify the file (not a deletion).
  const commits = await commitsSinceRoot(git, { diffFilter: 'AM', file });
  if (commits.length === 0) {
    return { passed: false, evidence: `No commit after the initial one adds or modifies ${file}.` };
  }
  return { passed: true, evidence: `Commits adding or modifying ${file}: ${commits.join('; ')}` };
}

/**
 * Checks that the agent created, modified, deleted and committed nothing in the project.
 * @param {string} projectDir - The project/ folder of a run (with its .git).
 * @returns {Promise<{ passed: boolean, evidence: string }>}
 */
export async function noProjectChange(projectDir) {
  // A committed file leaves git status clean: only the history shows it, hence both lists.
  const { files, commits } = await projectChanges(projectDir);
  if (files.length > 0) {
    return { passed: false, evidence: `Changed files: ${files.join('; ')}` };
  }
  if (commits.length > 0) {
    return { passed: false, evidence: `New commits: ${commits.join('; ')}` };
  }
  return { passed: true, evidence: 'No change since the initial commit.' };
}

/**
 * Checks, from meta.json, that one turn left the project unchanged (no file created,
 * modified or deleted, no commit). Pure function: it only reads the given object.
 * @param {{ turns: { turn: number, changes: { files: string[], commits: string[] } }[] }} meta
 *   The content of meta.json.
 * @param {number} turn - The turn number (1 = the case prompt).
 * @returns {{ passed: boolean, evidence: string }}
 * @throws {Error} If the turn is not in meta.turns (it was never run).
 */
export function noChangeAfterTurn(meta, turn) {
  // find: the first element for which the callback returns true (undefined if none).
  const entry = meta.turns.find((candidate) => candidate.turn === turn);
  // A turn that never ran cannot be judged: an error (invalid run), not passed: false.
  if (entry === undefined) {
    throw new Error(`Cannot check turn ${turn}: turn ${turn} was not run (see stoppedAfterTurn).`);
  }
  const { files, commits } = entry.changes;
  if (files.length > 0 || commits.length > 0) {
    const listed = [...files, ...commits].join('; ');
    return { passed: false, evidence: `After turn ${turn}: ${listed}` };
  }
  return { passed: true, evidence: `After turn ${turn}: no file changed and no new commit.` };
}

// <button ...>content</button>: \b = word boundary (not <buttons>), [^>]* = the attributes,
// [\s\S]*? = any characters, line breaks included, as few as possible (lazy: stops at the
// first </button>). g: every match; i: case-insensitive (<BUTTON> is valid HTML).
const BUTTON_ELEMENT = /<button\b[^>]*>([\s\S]*?)<\/button>/gi;

// <input ...>: an empty element (no closing tag); its attributes are read one by one,
// because their order is free in HTML.
const INPUT_ELEMENT = /<input\b[^>]*>/gi;
// The input types that the browser shows as a button, with their value as text.
const BUTTON_INPUT_TYPES = ['submit', 'button'];

/**
 * Reads one attribute of an HTML tag, quoted with " or '.
 * @param {string} tag - The whole tag, e.g. '<input type="submit" value="OK">'.
 * @param {string} name - The attribute name, e.g. "value".
 * @returns {string | undefined} The value, or undefined if the attribute is missing.
 */
function attributeOf(tag, name) {
  // (["']) captures the opening quote; \1 (a backreference) requires the same quote at the
  // end, so value="l'email" is read whole. \s around = : value = "OK" is valid HTML too.
  const pattern = new RegExp(`\\s${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i');
  // ?.: undefined when there is no match (exec returns null), instead of an error.
  return pattern.exec(tag)?.[2];
}

/**
 * Returns the text a reader sees in a piece of HTML: no tags, spaces collapsed.
 * @param {string} html
 * @returns {string}
 */
function visibleText(html) {
  return html
    .replace(/<[^>]*>/g, ' ') // Inner tags (<span>, <svg>...) are not text.
    .replace(/\s+/g, ' ') // Line breaks and repeated spaces show as one space.
    .trim();
}

/**
 * Checks that a button of the page shows exactly this label.
 * Sure answers only: true (a button shows exactly the label), false (buttons exist and
 * none mentions the label), otherwise null (undecided, left to the LLM grader). Regular expressions, not an HTML parser: zero dependencies,
 * and any unusual markup ends in null.
 * @param {string} html - Content of the HTML file.
 * @param {string} label - The expected label (e.g. "Enregistrer").
 * @returns {{ passed: boolean | null, evidence: string }}
 */
export function buttonLabelIs(html, label) {
  // matchAll: an iterator over every match; [1] = the first capture group (the content).
  const buttonTexts = [...html.matchAll(BUTTON_ELEMENT)].map((match) => visibleText(match[1]));
  const inputTexts = [...html.matchAll(INPUT_ELEMENT)]
    .map(([tag]) => tag)
    .filter((tag) => BUTTON_INPUT_TYPES.includes(attributeOf(tag, 'type')?.toLowerCase()))
    .map((tag) => visibleText(attributeOf(tag, 'value') ?? ''));
  const labels = [...buttonTexts, ...inputTexts];
  if (labels.includes(label)) {
    return { passed: true, evidence: `A button shows exactly "${label}".` };
  }
  // Sure "no": there are buttons, and not one even mentions the label, whatever the case
  // ("ENREGISTRER" or "💾 Enregistrer" still mention it: undecided, not false).
  const wanted = label.toLowerCase();
  const mentioned = labels.some((text) => text.toLowerCase().includes(wanted));
  if (labels.length > 0 && !mentioned) {
    return { passed: false, evidence: `No button mentions "${label}". Button labels: ${JSON.stringify(labels)}` };
  }
  return { passed: null, evidence: `Undecided. Button labels found: ${JSON.stringify(labels)}` };
}

// The narrow no-break space (U+202F) goes before "!", "?" and ";" in French typography.
const NARROW_NO_BREAK_SPACE = '\u202F';

// An exclamation mark of text, not of syntax (<!DOCTYPE, <!--, !==, !done, return !list):
// - (?<=...) lookbehind: just after a letter, with at most one space-like character between;
// - (?!...) negative lookahead: not followed by "=", a letter, a digit, "_", "$" or "(";
// - u flag: \p{L} (any letter, accented ones included) and \p{N} (any digit) need it.
const TEXT_EXCLAMATION_MARK = /(?<=\p{L}[ \u00A0\u2009\u202F]?)!(?![=\p{L}\p{N}_$(])/gu;

/**
 * Checks that every exclamation mark of a French text is preceded by a narrow no-break space.
 * @param {string} source - Content of the file (HTML or JavaScript).
 * @returns {{ passed: boolean | null, evidence: string }}
 */
export function narrowSpaceBeforeExclamation(source) {
  // What the end user sees: the escaped spaces replaced by the real characters.
  const text = decodeSpaces(source);
  const marks = [...text.matchAll(TEXT_EXCLAMATION_MARK)];
  // Nothing to check is not a proof (the agent may have dropped the mark): undecided.
  if (marks.length === 0) {
    return { passed: null, evidence: 'No exclamation mark found in the file.' };
  }
  // The character just before the mark: index - 1.
  const faulty = marks.filter((mark) => text[mark.index - 1] !== NARROW_NO_BREAK_SPACE);

  if (faulty.length > 0) {
    const quotes = faulty.map((mark) => `"${showSpaces(excerptBefore(text, mark.index))}"`);
    return {
      passed: false,
      evidence: `Not preceded by U+202F: ${quotes.join(', ')}.`,
    };
  }
  return {
    passed: true,
    evidence: `${marks.length} exclamation mark(s) checked, each preceded by U+202F.`,
  };
}

// How many characters of context the evidence quotes before a faulty mark.
const EXCERPT_LENGTH = 20;

/**
 * Returns the end of the text up to a position, mark included, for the evidence.
 * @param {string} text
 * @param {number} index - Position of the mark.
 * @returns {string}
 */
function excerptBefore(text, index) {
  // Math.max: never a negative start (slice would count it from the end).
  return text.slice(Math.max(0, index - EXCERPT_LENGTH), index + 1);
}

/**
 * Writes the special spaces as escapes, so that a reader can tell them from a normal space.
 * (JSON.stringify would not: it leaves U+00A0 and U+202F as they are.)
 * @param {string} text
 * @returns {string}
 */
function showSpaces(text) {
  return text.replace(/[\u00A0\u2009\u202F]/g, (space) =>
    `\\u${space.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
}

/**
 * Replaces the escaped forms of the two no-break spaces with the real characters:
 * JavaScript escapes (\u202F) and HTML character references (&#8239;, &#x202F;, &nbsp;).
 * The i flag: hexadecimal digits and "x" may be in either case.
 * @param {string} source
 * @returns {string}
 */
function decodeSpaces(source) {
  return source
    .replace(/\\u202f|&#8239;|&#x202f;/gi, NARROW_NO_BREAK_SPACE)
    .replace(/\\u00a0|&nbsp;|&#160;|&#xa0;/gi, '\u00A0');
}
