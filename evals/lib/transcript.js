// Renders the transcript of one agent turn as Markdown for the LLM grader.
// It keeps what the grader judges (replies, tool calls, tool results) and
// drops the rest (system events, hidden thinking, text injected by the system).

/**
 * Renders one turn: the user's prompt, then every useful event in order.
 * @param {{ prompt: string, events: object[] }} turn - The prompt sent to the
 *   agent and the stream-json events of its reply.
 * @returns {string} The Markdown transcript of the turn.
 */
export function renderTranscript({ prompt, events }) {
  const blocks = [section('User', prompt)];

  for (const event of events) {
    if (event.type !== 'assistant' && event.type !== 'user') continue;

    const parts = event.message?.content;
    if (!Array.isArray(parts)) continue;

    for (const part of parts) {
      const block = renderPart(event.type, part);
      if (block !== null) blocks.push(block);
    }
  }

  return blocks.join('\n\n');
}

/**
 * Renders one content block of an event, or returns null to drop it.
 * @param {'assistant' | 'user'} role
 * @param {object} part
 * @returns {string | null}
 */
function renderPart(role, part) {
  if (role === 'assistant' && part.type === 'text') {
    return section('Assistant', part.text);
  }
  if (role === 'assistant' && part.type === 'tool_use') {
    return section(`Assistant (tool call: ${part.name})`, fence(JSON.stringify(part.input), 'json'));
  }
  if (role === 'user' && part.type === 'tool_result') {
    const title = part.is_error ? 'Tool result (error)' : 'Tool result';
    return section(title, fence(resultText(part.content)));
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

function section(title, body) {
  return `### ${title}\n\n${body}`;
}

function fence(text, language = '') {
  return `\`\`\`${language}\n${text}\n\`\`\``;
}
