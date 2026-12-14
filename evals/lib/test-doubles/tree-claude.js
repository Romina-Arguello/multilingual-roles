// Test double of a claude CLI that starts a child process (like the Bash tool), then waits.
import { spawn } from 'node:child_process';

const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], {
  // stdio ignore: the child does not hold our output pipe, like a background shell.
  stdio: 'ignore',
  // On Windows, Node puts its children in a "job object" that ends them when Node ends:
  // the real claude.exe does not, so its children survive it. detached takes our child
  // out of that job, to behave like the real one. Not on macOS/Linux: there, detached
  // would also move the child out of the process group that the runner stops.
  detached: process.platform === 'win32',
  // No console window for the detached child on Windows.
  windowsHide: true,
});
// Not a real claude event: tells the test which process must be stopped too.
process.stdout.write(`${JSON.stringify({ type: 'fake_child', pid: child.pid })}\n`);

// Keeps this process alive far longer than any test timeout.
setTimeout(() => {}, 60_000);
