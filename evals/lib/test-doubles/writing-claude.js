// Test double of the claude CLI that changes the project: when the prompt is
// "CREATE <file>", it creates that file in its working folder, like an agent using Write.
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const prompt = args[args.indexOf('-p') + 1];
const match = /^CREATE (\S+)$/.exec(prompt);
if (match) {
  writeFileSync(match[1], 'created by the fake claude\n');
}

const events = [
  { type: 'system', subtype: 'init', cwd: process.cwd() },
  { type: 'result', subtype: 'success', is_error: false, num_turns: 1, total_cost_usd: 0 },
];
for (const event of events) {
  process.stdout.write(`${JSON.stringify(event)}\n`);
}
