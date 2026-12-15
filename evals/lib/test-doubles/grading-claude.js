// Test double of the claude CLI playing the LLM grader: it reads the task.md of its
// working folder and grades every asked assertion as passed. Never calls the API.
import { readFileSync } from 'node:fs';

// The titles written by buildGraderTask: ### Turn 1 · `02-replies-in-spanish`
const ASSERTION_TITLE = /^### Turn (\d+) · `([^`]+)`$/gm;

const task = readFileSync('task.md', 'utf8');
const verdicts = [...task.matchAll(ASSERTION_TITLE)].map(([, turn, id]) => ({
  id,
  turn: Number(turn),
  passed: true,
  evidence: `Fake evidence for ${id}.`,
}));
const reply = ['Fake grading.', '```json', JSON.stringify({ verdicts }, null, 2), '```'].join('\n');

const events = [
  { type: 'system', subtype: 'init', cwd: process.cwd() },
  { type: 'result', subtype: 'success', is_error: false, num_turns: 1, total_cost_usd: 0, result: reply },
];
for (const event of events) {
  // JSON Lines: one JSON object per line.
  process.stdout.write(`${JSON.stringify(event)}\n`);
}
