// Reads the human calibration grid and compares it with the LLM grader.

// "## s01-three-roles-one-task / with_skill / run-1"
const RUN_HEADING = /^## (\S+) \/ (\S+) \/ run-(\d+)$/;
// "### Turn 1"
const TURN_HEADING = /^### Turn (\d+)$/;
// "#### 01-replies-in-spanish"
const ASSERTION_HEADING = /^#### (\S+)$/;
// "- Verdict: PASS"
const VERDICT_LINE = /^- Verdict:(.*)$/;
// "- Evidence: ..."
const EVIDENCE_LINE = /^- Evidence:(.*)$/;

// The only verdicts a grader may write (no third value).
const VERDICTS = new Set(['PASS', 'FAIL']);

/**
 * Describes where an assertion is, for error messages and reports.
 * @param {{ caseName: string, config: string, run: number, turn: number, id: string }} assertion
 * @returns {string} For example "s01-case / with_skill / run-1 / turn 1 / 01-id".
 */
function describe({ caseName, config, run, turn, id }) {
  return `${caseName} / ${config} / run-${run} / turn ${turn} / ${id}`;
}

/**
 * Parses the calibration grid written by the human grader.
 * @param {string} markdown Content of calibration.md (LF or CRLF).
 * @returns {Array<{ caseName: string, config: string, run: number, turn: number,
 *   id: string, text: string, verdict: string, evidence: string }>}
 */
export function parseCalibration(markdown) {
  const assertions = [];
  let currentRun;
  let currentTurn;
  let current;
  // Lines of the evidence being read, or undefined outside an evidence.
  let evidenceLines;
  // Line number of each assertion heading, for error messages.
  const headingLines = new Map();

  for (const [index, line] of markdown.split(/\r?\n/).entries()) {
    // A heading always ends the evidence being read.
    if (line.startsWith('#')) {
      evidenceLines = undefined;
    }

    const runMatch = RUN_HEADING.exec(line);
    if (runMatch) {
      const [, caseName, config, run] = runMatch;
      currentRun = { caseName, config, run: Number(run) };
      continue;
    }

    const turnMatch = TURN_HEADING.exec(line);
    if (turnMatch) {
      currentTurn = Number(turnMatch[1]);
      continue;
    }

    const assertionMatch = ASSERTION_HEADING.exec(line);
    if (assertionMatch) {
      current = { ...currentRun, turn: currentTurn, id: assertionMatch[1] };
      assertions.push(current);
      headingLines.set(current, index + 1);
      continue;
    }

    if (current === undefined) {
      continue;
    }

    // An evidence runs until the next heading, blank lines included.
    if (evidenceLines !== undefined) {
      evidenceLines.push(line);
      current.evidence = evidenceLines.join('\n').trim();
      continue;
    }

    const verdictMatch = VERDICT_LINE.exec(line);
    if (verdictMatch) {
      const verdict = verdictMatch[1].trim();
      if (!VERDICTS.has(verdict)) {
        throw new Error(
          `Invalid verdict "${verdict}" at line ${index + 1} (${describe(current)}): ` +
            'write PASS or FAIL.',
        );
      }
      current.verdict = verdict;
      continue;
    }

    const evidenceMatch = EVIDENCE_LINE.exec(line);
    if (evidenceMatch) {
      evidenceLines = [evidenceMatch[1]];
      current.evidence = evidenceMatch[1].trim();
      continue;
    }

    // The first non-empty line after the heading is the assertion text.
    if (current.text === undefined && line.trim() !== '') {
      current.text = line.trim();
    }
  }

  // A missing line can only be detected once the whole grid is read.
  const unverdicted = assertions.find((assertion) => assertion.verdict === undefined);
  if (unverdicted !== undefined) {
    throw new Error(
      `Missing verdict for the assertion at line ${headingLines.get(unverdicted)} ` +
        `(${describe(unverdicted)}): add "- Verdict: PASS" or "- Verdict: FAIL".`,
    );
  }

  return assertions;
}

/**
 * Checks that every contaminated verdict is an assertion of the calibration grid.
 * Without this check, a typo would be reported as "agreed" in the report.
 * @param {ReturnType<typeof parseCalibration>} human Verdicts of the calibration grid.
 * @param {Array<{ caseName: string, config: string, run: number, turn: number, id: string }>}
 *   contaminated Human verdicts that were not given independently.
 * @throws {Error} If a position is not in the grid.
 */
export function checkContaminated(human, contaminated) {
  const gridPositions = new Set(human.map(describe));
  for (const position of contaminated) {
    if (!gridPositions.has(describe(position))) {
      throw new Error(
        `Unknown contaminated verdict ${describe(position)}: ` +
          'the calibration grid has no assertion at this position.',
      );
    }
  }
}

/**
 * Turns the grading files of one run into judge verdicts for compareVerdicts.
 * @param {{ caseName: string, config: string, run: number,
 *   grading: { expectations: Array<{ text: string, passed: boolean, evidence: string }> },
 *   scriptGrading: { expectations: Array<{ text: string, passed: boolean | null }> } }} files
 *   Content of grading.json and script-grading.json, already parsed.
 * @returns {Parameters<typeof compareVerdicts>[1]} One verdict per expectation of grading.json.
 */
export function judgeVerdictsOfRun({ caseName, config, run, grading, scriptGrading }) {
  // A script decided an assertion when it gave true or false (null = left to the LLM grader).
  const scriptPassed = new Map(
    scriptGrading.expectations.map(({ text, passed }) => [text, passed]),
  );
  return grading.expectations.map(({ text, passed, evidence }) => ({
    caseName,
    config,
    run,
    text,
    passed,
    evidence,
    decidedByScript: typeof scriptPassed.get(text) === 'boolean',
  }));
}

/**
 * Builds the key that joins a human verdict and a judge verdict.
 * grading.json has no assertion id, so the join uses the assertion text.
 * @param {{ caseName: string, config: string, run: number, text: string }} verdict
 * @returns {string}
 */
function joinKey({ caseName, config, run, text }) {
  return `${caseName} / ${config} / run-${run} / ${text}`;
}

/**
 * Converts a boolean verdict of grading.json to the scale of the calibration grid.
 * @param {boolean} passed
 * @returns {'PASS' | 'FAIL'}
 */
function toVerdict(passed) {
  return passed ? 'PASS' : 'FAIL';
}

/**
 * Builds an agreement summary.
 * @param {number} total Number of compared verdicts.
 * @param {number} agreed Number of verdicts on which the human and the judge agree.
 * @returns {{ total: number, agreed: number, rate: number }} rate is a fraction
 *   rounded to 2 decimals, like pass_rate in grading.json.
 */
function agreement(total, agreed) {
  return { total, agreed, rate: Math.round((agreed / total) * 100) / 100 };
}

/**
 * Names the cell of the confusion matrix for one pair of verdicts.
 * @param {boolean} humanPassed Verdict of the human grid (the reference).
 * @param {boolean} judgePassed Verdict of the judge.
 * @returns {'bothPass' | 'bothFail' | 'judgeTooLenient' | 'judgeTooStrict'}
 */
function confusionCell(humanPassed, judgePassed) {
  if (humanPassed === judgePassed) {
    return humanPassed ? 'bothPass' : 'bothFail';
  }
  return judgePassed ? 'judgeTooLenient' : 'judgeTooStrict';
}

/**
 * Indexes the judge verdicts by join key.
 * @param {Parameters<typeof compareVerdicts>[1]} judge
 * @returns {Map<string, Parameters<typeof compareVerdicts>[1][number]>}
 * @throws {Error} If two verdicts of one run have the same text.
 */
function indexJudgeVerdicts(judge) {
  const judgeByKey = new Map();
  for (const verdict of judge) {
    const key = joinKey(verdict);
    // new Map(pairs) would silently keep the last one.
    if (judgeByKey.has(key)) {
      const { caseName, config, run, text } = verdict;
      throw new Error(
        `Two judge verdicts for ${caseName} / ${config} / run-${run} with the text ` +
          `"${text}": each assertion text must appear once in a run.`,
      );
    }
    judgeByKey.set(key, verdict);
  }
  return judgeByKey;
}

/**
 * Compares the human calibration verdicts with the LLM grader verdicts.
 * @param {ReturnType<typeof parseCalibration>} human Verdicts of the calibration grid.
 * @param {Array<{ caseName: string, config: string, run: number, text: string,
 *   passed: boolean, evidence: string, decidedByScript: boolean }>} judge Expectations of
 *   grading.json, with their run and whether a script decided them (script-grading.json).
 * @returns {{ total: number, agreed: number, rate: number,
 *   byConfig: Record<string, { total: number, agreed: number, rate: number }>,
 *   llmOnly: { total: number, agreed: number, rate: number },
 *   confusion: { bothPass: number, bothFail: number, judgeTooLenient: number,
 *     judgeTooStrict: number },
 *   disagreements: Array<object> }} disagreements follow the order of the grid.
 */
export function compareVerdicts(human, judge) {
  const judgeByKey = indexJudgeVerdicts(judge);
  const disagreements = [];
  // Verdicts graded by the LLM grader, not by a script.
  let llmTotal = 0;
  let llmDisagreed = 0;
  // The human grid is the reference.
  const confusion = { bothPass: 0, bothFail: 0, judgeTooLenient: 0, judgeTooStrict: 0 };

  for (const humanVerdict of human) {
    const judgeVerdict = judgeByKey.get(joinKey(humanVerdict));
    // Never guess: a missing verdict would count as a false disagreement.
    if (judgeVerdict === undefined) {
      throw new Error(
        `No judge verdict for ${describe(humanVerdict)}: ` +
          `grading.json has no assertion with the text "${humanVerdict.text}".`,
      );
    }
    const gradedByLlm = !judgeVerdict.decidedByScript;
    if (gradedByLlm) {
      llmTotal += 1;
    }
    const humanPassed = humanVerdict.verdict === 'PASS';
    confusion[confusionCell(humanPassed, judgeVerdict.passed)] += 1;
    if (humanPassed === judgeVerdict.passed) {
      continue;
    }
    if (gradedByLlm) {
      llmDisagreed += 1;
    }

    const { caseName, config, run, turn, id, text } = humanVerdict;
    disagreements.push({
      caseName,
      config,
      run,
      turn,
      id,
      text,
      human: { verdict: humanVerdict.verdict, evidence: humanVerdict.evidence },
      judge: { verdict: toVerdict(judgeVerdict.passed), evidence: judgeVerdict.evidence },
    });
  }

  const configs = [...new Set(human.map((verdict) => verdict.config))];
  const byConfig = Object.fromEntries(
    configs.map((config) => {
      const total = human.filter((verdict) => verdict.config === config).length;
      const disagreed = disagreements.filter((verdict) => verdict.config === config).length;
      return [config, agreement(total, total - disagreed)];
    }),
  );

  return {
    ...agreement(human.length, human.length - disagreements.length),
    byConfig,
    llmOnly: agreement(llmTotal, llmTotal - llmDisagreed),
    confusion,
    disagreements,
  };
}

/**
 * Renders one row of the agreement table.
 * @param {string} scope Name of the first column.
 * @param {{ total: number, agreed: number, rate: number }} summary
 * @returns {string}
 */
function agreementRow(scope, { total, agreed, rate }) {
  return `| ${scope} | ${agreed} | ${total} | ${rate.toFixed(2)} |`;
}

/**
 * Renders an evidence as a fenced block, so that Markdown keeps it as it is.
 * Evidences may contain backticks, never tildes.
 * @param {string} evidence
 * @returns {string[]} Lines of the block.
 */
function evidenceBlock(evidence) {
  return ['~~~text', evidence, '~~~'];
}

/**
 * Renders one disagreement of the report.
 * @param {ReturnType<typeof compareVerdicts>['disagreements'][number]} disagreement
 * @param {number} index Position in the list, from 0.
 * @param {Set<string>} contaminatedKeys Locations (see describe) of contaminated human verdicts.
 * @returns {string[]} Lines of the section, ending with a blank line.
 */
function disagreementLines(disagreement, index, contaminatedKeys) {
  const { text, human, judge } = disagreement;
  const location = describe(disagreement);
  const mark = contaminatedKeys.has(location) ? ' ⚠️ contaminated' : '';
  return [
    `### ${index + 1}. ${location}${mark}`,
    '',
    text,
    '',
    `Human: ${human.verdict}`,
    '',
    ...evidenceBlock(human.evidence),
    '',
    `Judge: ${judge.verdict}`,
    '',
    ...evidenceBlock(judge.evidence),
    '',
  ];
}

/**
 * Renders the list of contaminated human verdicts, with their status.
 * @param {Array<{ caseName: string, config: string, run: number, turn: number, id: string }>}
 *   contaminated Human verdicts that were not given independently.
 * @param {Map<string, number>} disagreementNumbers Number of each disagreement, by location.
 * @returns {string[]} Lines of the section, ending with a blank line; none if the list is empty.
 */
function contaminatedLines(contaminated, disagreementNumbers) {
  if (contaminated.length === 0) {
    return [];
  }
  return [
    `## Contaminated human verdicts (${contaminated.length})`,
    '',
    'The human did not grade these assertions independently: read their agreement with caution.',
    '',
    ...contaminated.map((position) => {
      const location = describe(position);
      const number = disagreementNumbers.get(location);
      return `- ${location}: ${number === undefined ? 'agreed' : `disagreement ${number}`}`;
    }),
    '',
  ];
}

/**
 * Renders the result of compareVerdicts as a Markdown report.
 * @param {ReturnType<typeof compareVerdicts>} comparison
 * @param {{ contaminated?: Array<{ caseName: string, config: string, run: number,
 *   turn: number, id: string }> }} [options] contaminated lists the human verdicts that
 *   were not given independently (the human saw help or a verdict before grading).
 * @returns {string} Markdown text, LF line endings, with a final newline.
 */
export function renderCalibrationReport(comparison, { contaminated = [] } = {}) {
  const { byConfig, llmOnly, confusion, disagreements } = comparison;
  const contaminatedKeys = new Set(contaminated.map(describe));
  const disagreementNumbers = new Map(
    disagreements.map((disagreement, index) => [describe(disagreement), index + 1]),
  );
  const disagreementSection =
    disagreements.length === 0
      ? ['None.', '']
      : disagreements.flatMap((disagreement, index) =>
          disagreementLines(disagreement, index, contaminatedKeys),
        );
  return [
    '# Calibration report',
    '',
    '## Agreement',
    '',
    '| Scope | Agreed | Total | Rate |',
    '| --- | ---: | ---: | ---: |',
    agreementRow('All verdicts', comparison),
    ...Object.entries(byConfig).map(([config, summary]) => agreementRow(config, summary)),
    agreementRow('LLM grader alone', llmOnly),
    '',
    '## Confusion matrix',
    '',
    'The human grid is the reference.',
    '',
    '| | Judge PASS | Judge FAIL |',
    '| --- | ---: | ---: |',
    `| Human PASS | ${confusion.bothPass} | ${confusion.judgeTooStrict} |`,
    `| Human FAIL | ${confusion.judgeTooLenient} | ${confusion.bothFail} |`,
    '',
    `Judge too lenient (human FAIL, judge PASS): ${confusion.judgeTooLenient}. ` +
      `Judge too strict (human PASS, judge FAIL): ${confusion.judgeTooStrict}.`,
    '',
    ...contaminatedLines(contaminated, disagreementNumbers),
    `## Disagreements (${disagreements.length})`,
    '',
    ...disagreementSection,
  ].join('\n');
}
