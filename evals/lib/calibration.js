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

  for (const line of markdown.split(/\r?\n/)) {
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
      continue;
    }

    if (current === undefined) {
      continue;
    }

    const verdictMatch = VERDICT_LINE.exec(line);
    if (verdictMatch) {
      current.verdict = verdictMatch[1].trim();
      continue;
    }

    const evidenceMatch = EVIDENCE_LINE.exec(line);
    if (evidenceMatch) {
      current.evidence = evidenceMatch[1].trim();
      continue;
    }

    // The first non-empty line after the heading is the assertion text.
    if (current.text === undefined && line.trim() !== '') {
      current.text = line.trim();
    }
  }

  return assertions;
}
