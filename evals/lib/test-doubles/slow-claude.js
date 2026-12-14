// Test double of a claude CLI that never finishes: prints one event, then waits.
process.stdout.write(`${JSON.stringify({ type: 'system', subtype: 'init' })}\n`);

// Keeps the process alive far longer than any test timeout.
setTimeout(() => {}, 60_000);
