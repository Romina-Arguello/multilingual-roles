// Tests for the launcher of the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gradeWithLlm, runGrader } from './grader.js';

/**
 * Builds a launcher that starts one of the fake claude programs with node.
 * @param {string} fileName - A file of lib/test-doubles/.
 * @returns {{ command: string, commandArgs: string[] }}
 */
function testDouble(fileName) {
  return {
    command: process.execPath,
    commandArgs: [join(import.meta.dirname, 'test-doubles', fileName)],
  };
}

// Prints its arguments and a result event: free, fast and deterministic.
const FAKE_CLAUDE = testDouble('fake-claude.js');
// Never ends by itself (60 s timer): only a timeout stops it.
const SLOW_CLAUDE = testDouble('slow-claude.js');
// Exits with code 1 and writes no result event.
const FAILING_CLAUDE = testDouble('failing-claude.js');
// Exits with code 0 but writes no result event.
const NO_RESULT_CLAUDE = testDouble('no-result-claude.js');
// Reads task.md and grades every asked assertion as passed, with a valid json block.
const GRADING_CLAUDE = testDouble('grading-claude.js');
// Like GRADING_CLAUDE, plus an eval_feedback that does not follow the schema.
const BAD_FEEDBACK_CLAUDE = testDouble('bad-feedback-claude.js');

const PROMPT = 'Grade task.md.';

/**
 * Runs a test body with a fresh empty grader folder, deleted afterwards even if it fails.
 * @param {(graderDir: string) => Promise<void>} callback - The test body.
 */
async function withGraderDir(callback) {
  const graderDir = await mkdtemp(join(tmpdir(), 'mr-grade-'));
  try {
    await callback(graderDir);
  } finally {
    // maxRetries: on Windows a folder can stay locked a few ms after a process ends.
    await rm(graderDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('runs the grader in its folder with read-only tools and returns its final text', async () => {
  await withGraderDir(async (graderDir) => {
    const reply = await runGrader({ graderDir, prompt: PROMPT }, FAKE_CLAUDE);

    // The text of the result event written by the fake claude.
    assert.equal(reply.text, 'Fake reply.');
    const init = reply.events.find((event) => event.type === 'system');
    // realpath on both sides: macOS reports /private/var for /var (a symbolic link).
    assert.equal(await realpath(init.cwd), await realpath(graderDir));
    const { args } = reply.events.find((event) => event.type === 'fake_args');
    // Value of an option: the argument right after its name.
    const valueOf = (name) => args[args.indexOf(name) + 1];
    assert.equal(valueOf('-p'), PROMPT);
    assert.equal(valueOf('--model'), 'claude-opus-5-5');
    assert.equal(valueOf('--tools'), 'Read,Glob,Grep');
  });
});

test('rejects with a clear error when the grader fails', async () => {
  await withGraderDir(async (graderDir) => {
    await assert.rejects(
      runGrader({ graderDir, prompt: PROMPT }, FAILING_CLAUDE),
      // A regex on the message: the error says who failed and how.
      /The LLM grader failed \(exit code 1\)/,
    );
  });
});

// The node:test timeout fails the test instead of letting it hang if the stop does not work.
test('rejects with a clear error when the grader times out', { timeout: 10_000 }, async () => {
  await withGraderDir(async (graderDir) => {
    await assert.rejects(
      // timeoutSeconds: 1 instead of the default, so that the test stays fast.
      runGrader({ graderDir, prompt: PROMPT, timeoutSeconds: 1 }, SLOW_CLAUDE),
      /The LLM grader timed out after 1 s/,
    );
  });
});

test('rejects with a clear error when the grader writes no final reply', async () => {
  await withGraderDir(async (graderDir) => {
    await assert.rejects(
      runGrader({ graderDir, prompt: PROMPT }, NO_RESULT_CLAUDE),
      /The LLM grader wrote no result event/,
    );
  });
});

/**
 * Runs a test body with a one-turn run folder, as runOnce saves it, deleted afterwards.
 * @param {(runDir: string) => Promise<void>} callback - The test body.
 */
async function withOneTurnRun(callback) {
  const root = await mkdtemp(join(tmpdir(), 'mr-llm-grade-'));
  try {
    const runDir = join(root, 'run-1');
    const turns = [{ turn: 1, exitCode: 0, timedOut: false, changes: { files: [], commits: [] } }];
    const event = { type: 'assistant', message: { content: [{ type: 'text', text: 'Hola' }] } };
    await mkdir(join(runDir, 'project'), { recursive: true });
    await writeFile(join(runDir, 'project', 'index.html'), '<form></form>');
    await writeFile(join(runDir, 'meta.json'), JSON.stringify({ turns }));
    await writeFile(join(runDir, 'turn-1.jsonl'), `${JSON.stringify(event)}\n`);
    await callback(runDir);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('grades the undecided assertions with the LLM grader and merges the verdicts', async () => {
  await withOneTurnRun(async (runDir) => {
    const scriptResults = [
      // Decided by the script: final, never asked to the grader.
      { id: '01-commit-created', turn: 1, text: 'A commit is created.', passed: false,
        evidence: 'No new commit.', source: 'script' },
      // No script: the fake grader decides it.
      { id: '02-replies-in-spanish', turn: 1, text: 'The agent replies in Spanish.',
        passed: null, evidence: 'No script: left to the LLM grader.', source: 'llm' },
    ];

    const { grading } = await gradeWithLlm(
      {
        loadedCase: { prompt: 'Crea un formulario', followups: [] },
        runDir,
        scriptResults,
        specExcerpts: '### FR-002 ...',
        prompt: PROMPT,
      },
      GRADING_CLAUDE,
    );

    assert.deepEqual(grading, {
      expectations: [
        { text: 'A commit is created.', passed: false, evidence: 'No new commit.' },
        { text: 'The agent replies in Spanish.', passed: true,
          evidence: 'Fake evidence for 02-replies-in-spanish.' },
      ],
      summary: { passed: 1, failed: 1, total: 2, pass_rate: 0.5 },
    });
  });
});

test('deletes the grader folder after grading', async () => {
  await withOneTurnRun(async (runDir) => {
    const { events } = await gradeWithLlm(
      {
        loadedCase: { prompt: 'Crea un formulario', followups: [] },
        runDir,
        scriptResults: [
          { id: '01-replies-in-spanish', turn: 1, text: 'The agent replies in Spanish.',
            passed: null, evidence: 'No script: left to the LLM grader.', source: 'llm' },
        ],
        specExcerpts: '### FR-002 ...',
        prompt: PROMPT,
      },
      GRADING_CLAUDE,
    );

    // The fake grader reports its working folder: the mr-grade-xxxxxx folder.
    const { cwd: graderDir } = events.find((event) => event.type === 'system');
    // access rejects with ENOENT when the path does not exist.
    await assert.rejects(access(graderDir), { code: 'ENOENT' });
  });
});

test('keeps the grader events on the error when its reply is malformed', async () => {
  await withOneTurnRun(async (runDir) => {
    // FAKE_CLAUDE replies "Fake reply.": no json block, so the reply is malformed.
    await assert.rejects(
      gradeWithLlm(
        {
          loadedCase: { prompt: 'Crea un formulario', followups: [] },
          runDir,
          scriptResults: [
            { id: '01-replies-in-spanish', turn: 1, text: 'The agent replies in Spanish.',
              passed: null, evidence: 'No script: left to the LLM grader.', source: 'llm' },
          ],
          specExcerpts: '### FR-002 ...',
          prompt: PROMPT,
        },
        FAKE_CLAUDE,
      ),
      (error) => {
        assert.match(error.message, /The grader reply has no ```json block/);
        // The events let grade.js save the grader transcript, so the reply is not lost.
        const result = error.events.find((event) => event.type === 'result');
        assert.equal(result.result, 'Fake reply.');
        return true;
      },
    );
  });
});

test('returns the warnings of the grader reply with the grading', async () => {
  await withOneTurnRun(async (runDir) => {
    const { grading, warnings } = await gradeWithLlm(
      {
        loadedCase: { prompt: 'Crea un formulario', followups: [] },
        runDir,
        scriptResults: [
          { id: '01-replies-in-spanish', turn: 1, text: 'The agent replies in Spanish.',
            passed: null, evidence: 'No script: left to the LLM grader.', source: 'llm' },
        ],
        specExcerpts: '### FR-002 ...',
        prompt: PROMPT,
      },
      BAD_FEEDBACK_CLAUDE,
    );

    // The verdict is kept and the malformed eval_feedback is not in grading.json.
    assert.deepEqual(grading, {
      expectations: [
        { text: 'The agent replies in Spanish.', passed: true,
          evidence: 'Fake evidence for 01-replies-in-spanish.' },
      ],
      summary: { passed: 1, failed: 0, total: 1, pass_rate: 1 },
    });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /eval_feedback .* it was dropped/);
  });
});

test('does not launch the grader when the scripts decided every assertion', async () => {
  await withOneTurnRun(async (runDir) => {
    // FAILING_CLAUDE: if gradeWithLlm launched it, the call would reject.
    const { grading, events, warnings } = await gradeWithLlm(
      {
        loadedCase: { prompt: 'Crea un formulario', followups: [] },
        runDir,
        scriptResults: [
          { id: '01-commit-created', turn: 1, text: 'A commit is created.', passed: true,
            evidence: 'Commit abc1234 contains index.html.', source: 'script' },
        ],
        specExcerpts: '### FR-002 ...',
        prompt: PROMPT,
      },
      FAILING_CLAUDE,
    );

    assert.deepEqual(grading, {
      expectations: [
        { text: 'A commit is created.', passed: true,
          evidence: 'Commit abc1234 contains index.html.' },
      ],
      summary: { passed: 1, failed: 0, total: 1, pass_rate: 1 },
    });
    // No grader, no stream-json output to save and no warning.
    assert.deepEqual(events, []);
    assert.deepEqual(warnings, []);
  });
});
