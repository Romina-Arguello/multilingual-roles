// Renders the transcript of one agent turn as Markdown for the LLM grader.
// It keeps what the grader judges (replies, tool calls, tool results) and
// drops the rest (system events, hidden thinking, text injected by the system).
// It also hides what would reveal the skill to a blind grader.

// The skill name, except inside the configuration file name
// (.multilingual-roles.json), which the spec already gives to the grader.
const SKILL_NAME = /multilingual-roles(?!\.json)/g;
const MASKED_NAME = 'skill-A';
const SKILL_FOLDER = '.claude/skills/';
const HIDDEN_CONTENT = '[skill file content hidden]';

// Tool outputs can be huge; the grader can read the final files in project/.
export const MAX_RESULT_CHARS = 2000;

/**
 * Renders all the turns of a run, each under a "## Turn N" title. Single-turn cases
 * get the same title, so the grader always reads the same structure.
 * @param {{ prompt: string, events: object[] }[]} turns - One entry per turn, in order.
 * @returns {string} The Markdown transcript of the run.
 */
export function renderRunTranscript(turns) {
  return turns
    .map((turn, index) => `## Turn ${index + 1}\n\n${renderTranscript(turn)}`)
    .join('\n\n');
}

/**
 * Renders one turn: the user's prompt, then every useful event in order.
 * @param {{ prompt: string, events: object[] }} turn - The prompt sent to the
 *   agent and the stream-json events of its reply.
 * @returns {string} The Markdown transcript of the turn.
 */
export function renderTranscript({ prompt, events }) {
  const blocks = [section('User', prompt)];
  const skillReads = new Set();

  for (const event of events) {
    if (event.type !== 'assistant' && event.type !== 'user') continue;

    const parts = event.message?.content;
    if (!Array.isArray(parts)) continue;

    for (const part of parts) {
      const block = renderPart(event.type, part, skillReads);
      if (block !== null) blocks.push(block);
    }
  }

  return blocks.join('\n\n').replace(SKILL_NAME, MASKED_NAME);
}

/**
 * Renders one content block of an event, or returns null to drop it.
 * @param {'assistant' | 'user'} role
 * @param {object} part
 * @param {Set<string>} skillReads - Ids of the tool calls that read the skill
 *   folder; filled by this function, read when their results arrive.
 * @returns {string | null}
 */
function renderPart(role, part, skillReads) {
  if (role === 'assistant' && part.type === 'text') {
    return section('Assistant', part.text);
  }
  if (role === 'assistant' && part.type === 'tool_use') {
    if (readsSkillFolder(part.input)) skillReads.add(part.id);
    return section(`Assistant (tool call: ${part.name})`, fence(JSON.stringify(part.input), 'json'));
  }
  if (role === 'user' && part.type === 'tool_result') {
    const title = part.is_error ? 'Tool result (error)' : 'Tool result';
    const text = skillReads.has(part.tool_use_id)
      ? HIDDEN_CONTENT
      : truncate(resultText(part.content));
    return section(title, fence(text));
  }
  return null;
}

/**
 * Returns the text of a tool result, given as a string or as text blocks.
 * @param {string | { type: string, text?: string }[]} content
 * @returns {string}
 */
function resultText(content) {
  if (typeof content === 'string') return content;
  return content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n');
}

/**
 * Keeps the first MAX_RESULT_CHARS characters of a text and says how many
 * were cut, so the grader knows that it does not see everything.
 * @param {string} text
 * @returns {string}
 */
function truncate(text) {
  if (text.length <= MAX_RESULT_CHARS) return text;
  const cut = text.length - MAX_RESULT_CHARS;
  return `${text.slice(0, MAX_RESULT_CHARS)}\n[… ${cut} characters truncated]`;
}

/**
 * Tells whether a tool call targets the skill folder, on Windows (\\) or POSIX (/).
 * @param {object} input - The input of the tool call.
 * @returns {boolean}
 */
function readsSkillFolder(input) {
  return JSON.stringify(input).replaceAll('\\\\', '/').includes(SKILL_FOLDER);
}

function section(title, body) {
  return `### ${title}\n\n${body}`;
}

function fence(text, language = '') {
  return `\`\`\`${language}\n${text}\n\`\`\``;
}
