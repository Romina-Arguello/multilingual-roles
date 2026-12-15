// Test double of the claude CLI that ends normally (exit code 0) without a result event,
// like an output cut short: the caller must not trust a missing final reply.
const init = { type: 'system', subtype: 'init', cwd: process.cwd() };
process.stdout.write(`${JSON.stringify(init)}\n`);
