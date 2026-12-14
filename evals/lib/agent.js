// Launches Claude Code headless (claude -p) for one eval run.
import { spawn } from 'node:child_process';

// Full model name, not an alias: an alias such as "sonnet" can change target.
// Exported: the runner records it with every result (reproducibility).
export const MODEL = 'claude-sonnet-5-5';
// Without "user": the user's own ~/.claude settings must not reach the run.
const SETTING_SOURCES = 'project,local';

/**
 * Runs the agent on one prompt, inside the test project.
 * @param {{ workspace: string, prompt: string, options?: object, sessionId?: string,
 *   resume?: boolean }} run - Where and what to run; options is the front matter of prompt.md;
 *   sessionId names the session, resume continues it (turns 2 and later).
 * @param {{ command?: string, commandArgs?: string[] }} [launcher] - The program to start;
 *   the tests inject a fake claude here.
 * @returns {Promise<{ exitCode: number | null, timedOut: boolean, events: object[] }>}
 *   Exit code (null when the process was stopped), timeout flag and stream-json events.
 */
export async function runAgent(run, launcher = {}) {
  const { command = 'claude', commandArgs = [] } = launcher;
  const args = [
    ...commandArgs,
    '-p', run.prompt,
    '--model', MODEL,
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
    });
    let stdout = '';
    let timedOut = false;
    const timer =
      timeoutMs === undefined
        ? null
        : setTimeout(() => {
            timedOut = true;
            // Asks the program to stop; "close" is emitted once it has ended.
            child.kill();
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
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, stdout, timedOut });
    });
  });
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
