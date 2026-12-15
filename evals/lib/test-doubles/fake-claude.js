// Test double of the claude CLI: prints stream-json events and never calls the API.
const events = [
  { type: 'system', subtype: 'init', cwd: process.cwd() },
  // Not a real claude event: lets the tests check the arguments the runner passed.
  { type: 'fake_args', args: process.argv.slice(2) },
  // result: the final text of the agent, as in the real result event.
  {
    type: 'result',
    subtype: 'success',
    is_error: false,
    num_turns: 1,
    total_cost_usd: 0,
    result: 'Fake reply.',
  },
];

for (const event of events) {
  // JSON Lines: one JSON object per line.
  process.stdout.write(`${JSON.stringify(event)}\n`);
}
