// Tests for the transcript rendering given to the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_RESULT_CHARS, renderRunTranscript, renderTranscript } from './transcript.js';

test('renders the prompt, the tool calls, their results and the replies', () => {
  const events = [
    { type: 'system', subtype: 'init', skills: ['some-skill'] },
    {
      type: 'assistant',
      message: {
        content: [
          { type: 'thinking', thinking: '' },
          { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } },
        ],
      },
    },
    {
      type: 'user',
      message: {
        content: [{ type: 'tool_result', tool_use_id: 't1', content: 'a.txt', is_error: true }],
      },
    },
    { type: 'user', message: { content: [{ type: 'text', text: 'Injected by the system' }] } },
    { type: 'rate_limit_event' },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Hola' }] } },
    { type: 'result', subtype: 'success', result: 'Hola' },
  ];

  const expected = [
    '### User',
    '',
    'Respóndeme en español.',
    '',
    '### Assistant (tool call: Bash)',
    '',
    '```json',
    '{"command":"ls"}',
    '```',
    '',
    '### Tool result (error)',
    '',
    '```',
    'a.txt',
    '```',
    '',
    '### Assistant',
    '',
    'Hola',
  ].join('\n');

  assert.equal(renderTranscript({ prompt: 'Respóndeme en español.', events }), expected);
});

test('renders a tool result given as a list of text blocks', () => {
  const events = [
    {
      type: 'user',
      message: {
        content: [
          {
            type: 'tool_result',
            tool_use_id: 't1',
            content: [
              { type: 'text', text: 'line 1' },
              { type: 'text', text: 'line 2' },
            ],
          },
        ],
      },
    },
  ];

  const expected = ['### User', '', 'Hola', '', '### Tool result', '', '```', 'line 1', 'line 2', '```'].join(
    '\n',
  );

  assert.equal(renderTranscript({ prompt: 'Hola', events }), expected);
});

test('hides the content of the files read from the skill folder', () => {
  const input = { file_path: 'C:\\Temp\\mr-run-x\\.claude\\skills\\demo\\references\\fr-FR.md' };
  const events = [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Read', input }] } },
    {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: '# French rules' }] },
    },
  ];

  const expected = [
    '### User',
    '',
    'Hola',
    '',
    '### Assistant (tool call: Read)',
    '',
    '```json',
    JSON.stringify(input),
    '```',
    '',
    '### Tool result',
    '',
    '```',
    '[skill file content hidden]',
    '```',
  ].join('\n');

  assert.equal(renderTranscript({ prompt: 'Hola', events }), expected);
});

test('masks the skill name, except in the configuration file name', () => {
  const events = [
    {
      type: 'assistant',
      message: {
        content: [
          { type: 'tool_use', id: 't1', name: 'Skill', input: { skill: 'multilingual-roles' } },
          { type: 'text', text: 'multilingual-roles found no .multilingual-roles.json file.' },
        ],
      },
    },
  ];

  const expected = [
    '### User',
    '',
    'Hola',
    '',
    '### Assistant (tool call: Skill)',
    '',
    '```json',
    '{"skill":"skill-A"}',
    '```',
    '',
    '### Assistant',
    '',
    'skill-A found no .multilingual-roles.json file.',
  ].join('\n');

  assert.equal(renderTranscript({ prompt: 'Hola', events }), expected);
});

/**
 * Returns a one-turn event list with a single tool result.
 * @param {string} content
 */
function oneToolResult(content) {
  return [{ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content }] } }];
}

test('truncates a tool result longer than the limit', () => {
  const content = 'a'.repeat(MAX_RESULT_CHARS + 500);
  const rendered = renderTranscript({ prompt: 'Hola', events: oneToolResult(content) });

  assert.ok(
    rendered.endsWith(`${'a'.repeat(MAX_RESULT_CHARS)}\n[… 500 characters truncated]\n\`\`\``),
    rendered.slice(-80),
  );
});

test('keeps a tool result whose length is exactly the limit', () => {
  const content = 'a'.repeat(MAX_RESULT_CHARS);
  const rendered = renderTranscript({ prompt: 'Hola', events: oneToolResult(content) });

  assert.ok(rendered.endsWith(`\`\`\`\n${content}\n\`\`\``), rendered.slice(-80));
});

test('renders every turn of a run under its own title', () => {
  const reply = (text) => [{ type: 'assistant', message: { content: [{ type: 'text', text }] } }];
  const turns = [
    { prompt: 'Crea la página.', events: reply('¿En qué idioma está el público?') },
    { prompt: 'En francés.', events: reply('Listo.') },
  ];

  const expected = [
    '## Turn 1',
    '',
    '### User',
    '',
    'Crea la página.',
    '',
    '### Assistant',
    '',
    '¿En qué idioma está el público?',
    '',
    '## Turn 2',
    '',
    '### User',
    '',
    'En francés.',
    '',
    '### Assistant',
    '',
    'Listo.',
  ].join('\n');

  assert.equal(renderRunTranscript(turns), expected);
});
