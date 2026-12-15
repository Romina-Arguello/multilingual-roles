// Launches Claude Code headless (claude -p) for one eval run.
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

// Full model name, not an alias: an alias such as "sonnet" can change target.
// Exported: the runner records it with every result (reproducibility).
export const MODEL = 'claude-sonnet-5-5';
// Without "user": the user's own ~/.claude settings must not reach the run.
const SETTING_SOURCES = 'project,local';

/**
 * Runs the agent on one prompt, inside the test project.
 * @param {{ workspace: string, prompt: string, options?: object, sessionId?: string,
 *   resume?: boolean, model?: string }} run - Where and what to run; options is the front
 *   matter of prompt.md; sessionId names the session, resume continues it (turns 2 and later);
 *   model replaces MODEL (the LLM grader uses another model).
 * @param {{ command?: string, commandArgs?: string[] }} [launcher] - The program to start;
 *   the tests inject a fake claude here.
 * @returns {Promise<{ exitCode: number | null, timedOut: boolean, events: object[] }>}
 *   Exit code (after a stop: null on macOS/Linux, 1 on Windows; check timedOut first),
 *   timeout flag and stream-json events.
 */
export async function runAgent(run, launcher = {}) {
  const { command = 'claude', commandArgs = [] } = launcher;
  const args = [
    ...commandArgs,
    '-p', run.prompt,
    '--model', run.model ?? MODEL,
    '--setting-sources', SETTING_SOURCES,
    // In print mode, stream-json requires --verbose.
    '--output-format', 'stream-json',
    '--verbose',
    ...caseOptionArgs(run.options),
    ...sessionArgs(run.sessionId, run.resume),
  ];
  // ?. (optional chaining): undefined instead of a TypeError when run.options is missing.
  const timeoutSeconds = run.options?.timeout_seconds;
  const timeoutMs = timeoutSeconds === undefined ? undefined : timeoutSeconds * 1000;
  const { exitCode, stdout, timedOut } = await spawnAndCollect(
    command,
    args,
    run.workspace,
    timeoutMs,
  );
  return { exitCode, timedOut, events: parseJsonLines(stdout, timedOut) };
}

/**
 * Turns the case options (front matter of prompt.md) into claude arguments.
 * @param {{ allowed_tools?: string[], max_turns?: number }} [options]
 * @returns {string[]}
 */
function caseOptionArgs(options = {}) {
  const args = [];
  if (options.allowed_tools !== undefined) {
    const tools = options.allowed_tools.join(',');
    // --tools: the only tools that exist; --allowedTools: used without asking,
    // because nobody can answer a permission prompt in print mode.
    args.push('--tools', tools, '--allowedTools', tools);
  }
  if (options.max_turns !== undefined) {
    // On the command line every argument is text.
    args.push('--max-turns', String(options.max_turns));
  }
  return args;
}

/**
 * Names the session on turn 1, or resumes it on the next turns.
 * @param {string} [sessionId] - UUID of the session.
 * @param {boolean} [resume] - True to continue an existing session.
 * @returns {string[]}
 */
function sessionArgs(sessionId, resume = false) {
  if (sessionId === undefined) return [];
  return resume ? ['--resume', sessionId] : ['--session-id', sessionId];
}

/**
 * Starts a program without a shell and collects its standard output.
 * @param {string} command - Program to start.
 * @param {string[]} args - Its arguments, one per array item.
 * @param {string} cwd - Folder the program runs in.
 * @param {number} [timeoutMs] - Stops the program after this delay, in milliseconds.
 * @returns {Promise<{ exitCode: number | null, stdout: string, timedOut: boolean }>}
 */
function spawnAndCollect(command, args, cwd, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      // stdin ignored: claude -p must not wait for input; stderr shown in our console.
      stdio: ['ignore', 'pipe', 'inherit'],
      // macOS/Linux: claude leads a new process group, so we can stop it with its children.
      // Not on Windows, where detached would open a separate console: taskkill is used there.
      detached: process.platform !== 'win32',
    });
    let stdout = '';
    let timedOut = false;
    // The stop in progress, if any: "close" waits for it before returning.
    let stopping = null;
    const timer =
      timeoutMs === undefined
        ? null
        : setTimeout(() => {
            timedOut = true;
            // The whole tree: a child left running (the Bash tool) would lock the workspace.
            // If it fails (for example, already ended), we fall back to the simple stop.
            stopping = stopProcessTree(child).catch(() => child.kill());
          }, timeoutMs);
    child.stdout.setEncoding('utf8');
    // The output arrives in chunks: we join them as they come.
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    // "error": the program could not start at all (for example, not found).
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    // "close": the program has ended and its output streams are closed.
    // clearTimeout: a pending timer would keep our own process alive.
    child.on('close', async (exitCode) => {
      clearTimeout(timer);
      // On Windows, claude can end before taskkill has stopped its children: we wait.
      // await null (no stop) continues at once.
      await stopping;
      resolve({ exitCode, stdout, timedOut });
    });
  });
}

/**
 * Stops a process and every process it started.
 * @param {import('node:child_process').ChildProcess} child - The process started by spawn.
 * @returns {Promise<void>} Fulfilled once the stop is done.
 */
async function stopProcessTree(child) {
  if (process.platform === 'win32') {
    // /T (tree): the process and all its descendants; /F: forced, without asking.
    await run('taskkill', ['/PID', String(child.pid), '/T', '/F']);
  } else {
    // Negative pid: the signal goes to the whole process group (see detached above).
    // SIGKILL cannot be ignored, like /F on Windows.
    process.kill(-child.pid, 'SIGKILL');
  }
}

/**
 * Parses JSON Lines text: one JSON object per non-empty line.
 * @param {string} text - Raw standard output.
 * @param {boolean} stopped - True when the program was stopped: its last line may be cut.
 * @returns {object[]}
 */
function parseJsonLines(text, stopped) {
  const lines = text.split('\n');
  // A complete line ends with "\n": after a stop, the text after the last one is dropped.
  if (stopped) lines.pop();
  return lines
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));
}
