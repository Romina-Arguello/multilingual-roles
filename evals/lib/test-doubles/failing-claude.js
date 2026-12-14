// Test double of the claude CLI that fails: prints its init event, then exits with code 1.
const init = { type: 'system', subtype: 'init', cwd: process.cwd() };
process.stdout.write(`${JSON.stringify(init)}\n`);
// exitCode instead of process.exit(1): Node ends normally, after the output is written.
process.exitCode = 1;
