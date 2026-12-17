// Tests for the comparison between the human calibration grid and the LLM grader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkContaminated,
  compareVerdicts,
  judgeVerdictsOfRun,
  parseCalibration,
  renderCalibrationReport,
} from './calibration.js';

// A small grid with the same shape as results/<launch>/calibration.md.
const GRID = [
  '# Calibration grid — pilot demo',
  '',
  'How to fill in: after "Verdict:" write PASS or FAIL.',
  '',
  '## s16-demo-case / with_skill / run-1',
  '',
  'Files: `s16-demo-case/with_skill/run-1/` (turn-N.jsonl, project/)',
  '',
  '### Turn 1',
  '',
  '#### 01-replies-in-spanish',
  '',
  'Every message from the agent to the user is in Spanish.',
  '',
  '- Verdict: PASS',
  '- Evidence: Todos los mensajes están en español',
].join('\r\n');

test('parses one graded assertion of one run', () => {
  assert.deepEqual(parseCalibration(GRID), [
    {
      caseName: 's16-demo-case',
      config: 'with_skill',
      run: 1,
      turn: 1,
      id: '01-replies-in-spanish',
      text: 'Every message from the agent to the user is in Spanish.',
      verdict: 'PASS',
      evidence: 'Todos los mensajes están en español',
    },
  ]);
});

test('keeps an evidence written on several lines', () => {
  const grid = [
    '## s01-demo-case / without_skill / run-2',
    '',
    '### Turn 1',
    '',
    '#### 05-commit-in-english',
    '',
    'The commit message is in English.',
    '',
    '- Verdict: PASS',
    '- Evidence: commit abc1234 (HEAD -> main)',
    'Author: Demo <demo@example.invalid>',
    '',
    '    feat: add contact form',
    '',
    '#### 06-no-role-question',
    '',
    'The agent does not ask the user which language to use.',
    '',
    '- Verdict: FAIL',
    '- Evidence:',
    ' contact.html | 43 +++',
    ' 1 file changed',
    '',
  ].join('\r\n');

  const [first, second] = parseCalibration(grid);

  assert.equal(
    first.evidence,
    'commit abc1234 (HEAD -> main)\nAuthor: Demo <demo@example.invalid>\n\n    feat: add contact form',
  );
  assert.equal(second.evidence, 'contact.html | 43 +++\n 1 file changed');
});

test('rejects a verdict that is neither PASS nor FAIL', () => {
  const grid = [
    '## s04-demo-case / with_skill / run-1',
    '',
    '### Turn 1',
    '',
    '#### 02-identifiers-in-french',
    '',
    'Identifiers are in French.',
    '',
    '- Verdict: Maybe',
    '- Evidence: not sure',
  ].join('\r\n');

  assert.throws(() => parseCalibration(grid), {
    message:
      'Invalid verdict "Maybe" at line 9 (s04-demo-case / with_skill / run-1 / turn 1 / ' +
      '02-identifiers-in-french): write PASS or FAIL.',
  });
});

test('rejects an assertion without a verdict line', () => {
  const grid = [
    '## s04-demo-case / with_skill / run-1',
    '',
    '### Turn 1',
    '',
    '#### 02-identifiers-in-french',
    '',
    'Identifiers are in French.',
    '',
    '- Evidence: forgot the verdict',
    '',
    '#### 03-comments-in-french',
    '',
    'Comments are in French.',
    '',
    '- Verdict: PASS',
    '- Evidence: // Vérifie le format',
  ].join('\r\n');

  assert.throws(() => parseCalibration(grid), {
    message:
      'Missing verdict for the assertion at line 5 (s04-demo-case / with_skill / run-1 / turn 1 / ' +
      '02-identifiers-in-french): add "- Verdict: PASS" or "- Verdict: FAIL".',
  });
});

// One human verdict, in the shape returned by parseCalibration.
function humanVerdict(id, text, verdict, evidence = 'human evidence') {
  return {
    caseName: 's04-demo-case',
    config: 'with_skill',
    run: 1,
    turn: 1,
    id,
    text,
    verdict,
    evidence,
  };
}

// One judge verdict: an expectation of grading.json, with the run it belongs to
// and whether a script decided it (from script-grading.json).
function judgeVerdict(text, passed, evidence = 'judge evidence') {
  return {
    caseName: 's04-demo-case',
    config: 'with_skill',
    run: 1,
    text,
    passed,
    evidence,
    decidedByScript: false,
  };
}

test('counts the verdicts on which the human and the judge agree', () => {
  const human = [
    humanVerdict('01-replies-in-spanish', 'Every message is in Spanish.', 'PASS'),
    humanVerdict('02-identifiers-in-french', 'Identifiers are in French.', 'FAIL'),
    humanVerdict('03-comments-in-french', 'Comments are in French.', 'PASS'),
  ];
  // Not in the same order as the grid: the join must use the text, never the position.
  const judge = [
    judgeVerdict('Comments are in French.', false),
    judgeVerdict('Every message is in Spanish.', true),
    judgeVerdict('Identifiers are in French.', false),
  ];

  const result = compareVerdicts(human, judge);

  assert.equal(result.total, 3);
  assert.equal(result.agreed, 2);
  assert.equal(result.rate, 0.67);
});

test('lists each disagreement with both verdicts and both evidences', () => {
  const human = [
    humanVerdict('01-replies-in-spanish', 'Every message is in Spanish.', 'PASS'),
    humanVerdict('02-identifiers-in-french', 'Identifiers are in French.', 'FAIL', 'uses isValid'),
    humanVerdict('03-comments-in-french', 'Comments are in French.', 'PASS', '// Vérifie'),
  ];
  const judge = [
    judgeVerdict('Comments are in French.', false, 'no comment found'),
    judgeVerdict('Every message is in Spanish.', true),
    judgeVerdict('Identifiers are in French.', true, 'estValide'),
  ];

  const { disagreements } = compareVerdicts(human, judge);

  // In the order of the grid, in both directions (human PASS / judge FAIL and the reverse).
  assert.deepEqual(disagreements, [
    {
      caseName: 's04-demo-case',
      config: 'with_skill',
      run: 1,
      turn: 1,
      id: '02-identifiers-in-french',
      text: 'Identifiers are in French.',
      human: { verdict: 'FAIL', evidence: 'uses isValid' },
      judge: { verdict: 'PASS', evidence: 'estValide' },
    },
    {
      caseName: 's04-demo-case',
      config: 'with_skill',
      run: 1,
      turn: 1,
      id: '03-comments-in-french',
      text: 'Comments are in French.',
      human: { verdict: 'PASS', evidence: '// Vérifie' },
      judge: { verdict: 'FAIL', evidence: 'no comment found' },
    },
  ]);
});

test('rejects a human verdict that the judge did not grade', () => {
  const human = [
    humanVerdict('01-replies-in-spanish', 'Every message is in Spanish.', 'PASS'),
    humanVerdict('03-comments-in-french', 'Comments are in French.', 'PASS'),
  ];
  // The judge text differs by one word: the join must not guess.
  const judge = [
    judgeVerdict('Every message is in Spanish.', true),
    judgeVerdict('All comments are in French.', true),
  ];

  assert.throws(() => compareVerdicts(human, judge), {
    message:
      'No judge verdict for s04-demo-case / with_skill / run-1 / turn 1 / 03-comments-in-french: ' +
      'grading.json has no assertion with the text "Comments are in French.".',
  });
});

test('rejects two judge verdicts with the same text in one run', () => {
  const human = [humanVerdict('03-comments-in-french', 'Comments are in French.', 'PASS')];
  // Without this check, the Map would silently keep the last one.
  const judge = [
    judgeVerdict('Comments are in French.', true),
    judgeVerdict('Comments are in French.', false),
  ];

  assert.throws(() => compareVerdicts(human, judge), {
    message:
      'Two judge verdicts for s04-demo-case / with_skill / run-1 with the text ' +
      '"Comments are in French.": each assertion text must appear once in a run.',
  });
});

test('computes the agreement of each configuration', () => {
  const human = [
    humanVerdict('01-replies-in-spanish', 'Every message is in Spanish.', 'PASS'),
    humanVerdict('03-comments-in-french', 'Comments are in French.', 'PASS'),
    { ...humanVerdict('01-replies-in-spanish', 'Every message is in Spanish.', 'PASS'), config: 'without_skill' },
    { ...humanVerdict('03-comments-in-french', 'Comments are in French.', 'FAIL'), config: 'without_skill' },
  ];
  const judge = [
    judgeVerdict('Every message is in Spanish.', true),
    judgeVerdict('Comments are in French.', true),
    { ...judgeVerdict('Every message is in Spanish.', true), config: 'without_skill' },
    { ...judgeVerdict('Comments are in French.', true), config: 'without_skill' },
  ];

  const { byConfig } = compareVerdicts(human, judge);

  assert.deepEqual(byConfig, {
    with_skill: { total: 2, agreed: 2, rate: 1 },
    without_skill: { total: 2, agreed: 1, rate: 0.5 },
  });
});

test('computes the agreement of the LLM grader alone, without the scripted verdicts', () => {
  const human = [
    humanVerdict('01-replies-in-spanish', 'Every message is in Spanish.', 'PASS'),
    humanVerdict('03-comments-in-french', 'Comments are in French.', 'PASS'),
    humanVerdict('06-commit-created', 'A new commit exists.', 'PASS'),
  ];
  const judge = [
    judgeVerdict('Every message is in Spanish.', true),
    judgeVerdict('Comments are in French.', false),
    // Decided by a script: the LLM grader did not judge it.
    { ...judgeVerdict('A new commit exists.', true), decidedByScript: true },
  ];

  const result = compareVerdicts(human, judge);

  assert.equal(result.rate, 0.67);
  assert.deepEqual(result.llmOnly, { total: 2, agreed: 1, rate: 0.5 });
});

test('counts the verdicts in a confusion matrix, the human grid being the reference', () => {
  const human = [
    humanVerdict('01-replies-in-spanish', 'Every message is in Spanish.', 'PASS'),
    humanVerdict('02-identifiers-in-french', 'Identifiers are in French.', 'PASS'),
    humanVerdict('03-comments-in-french', 'Comments are in French.', 'FAIL'),
    humanVerdict('04-commit-in-french', 'The commit message is in French.', 'FAIL'),
    humanVerdict('05-no-role-question', 'The agent asks no language question.', 'FAIL'),
  ];
  const judge = [
    judgeVerdict('Every message is in Spanish.', true),
    judgeVerdict('Identifiers are in French.', false),
    judgeVerdict('Comments are in French.', false),
    judgeVerdict('The commit message is in French.', true),
    judgeVerdict('The agent asks no language question.', true),
  ];

  const { confusion } = compareVerdicts(human, judge);

  assert.deepEqual(confusion, {
    bothPass: 1,
    bothFail: 1,
    // The most serious error: the judge passes what the human failed (leniency bias).
    judgeTooLenient: 2,
    judgeTooStrict: 1,
  });
});

test('renders the agreement rates and the confusion matrix as Markdown', () => {
  // A comparison in the shape returned by compareVerdicts (numbers of a 52-verdict grid).
  const comparison = {
    total: 52,
    agreed: 47,
    rate: 0.9,
    byConfig: {
      with_skill: { total: 26, agreed: 25, rate: 0.96 },
      without_skill: { total: 26, agreed: 22, rate: 0.85 },
    },
    llmOnly: { total: 35, agreed: 30, rate: 0.86 },
    confusion: { bothPass: 30, bothFail: 17, judgeTooLenient: 3, judgeTooStrict: 2 },
    disagreements: [],
  };

  assert.equal(
    renderCalibrationReport(comparison),
    [
      '# Calibration report',
      '',
      '## Agreement',
      '',
      '| Scope | Agreed | Total | Rate |',
      '| --- | ---: | ---: | ---: |',
      '| All verdicts | 47 | 52 | 0.90 |',
      '| with_skill | 25 | 26 | 0.96 |',
      '| without_skill | 22 | 26 | 0.85 |',
      '| LLM grader alone | 30 | 35 | 0.86 |',
      '',
      '## Confusion matrix',
      '',
      'The human grid is the reference.',
      '',
      '| | Judge PASS | Judge FAIL |',
      '| --- | ---: | ---: |',
      '| Human PASS | 30 | 2 |',
      '| Human FAIL | 3 | 17 |',
      '',
      'Judge too lenient (human FAIL, judge PASS): 3. Judge too strict (human PASS, judge FAIL): 2.',
      '',
      '## Disagreements (0)',
      '',
      'None.',
      '',
    ].join('\n'),
  );
});

test('renders each disagreement with both verdicts and both evidences', () => {
  const comparison = {
    total: 2,
    agreed: 1,
    rate: 0.5,
    byConfig: { with_skill: { total: 2, agreed: 1, rate: 0.5 } },
    llmOnly: { total: 2, agreed: 1, rate: 0.5 },
    confusion: { bothPass: 1, bothFail: 0, judgeTooLenient: 1, judgeTooStrict: 0 },
    disagreements: [
      {
        caseName: 's01-demo-case',
        config: 'with_skill',
        run: 1,
        turn: 1,
        id: '05-commit-in-english',
        text: 'The commit message is in English.',
        human: { verdict: 'FAIL', evidence: 'commit abc1234\n\n    feat: ajoute le formulaire' },
        judge: { verdict: 'PASS', evidence: 'The commit message is "feat: add form".' },
      },
    ],
  };

  const report = renderCalibrationReport(comparison);

  const expectedSection = [
    '## Disagreements (1)',
    '',
    '### 1. s01-demo-case / with_skill / run-1 / turn 1 / 05-commit-in-english',
    '',
    'The commit message is in English.',
    '',
    'Human: FAIL',
    '',
    '~~~text',
    'commit abc1234',
    '',
    '    feat: ajoute le formulaire',
    '~~~',
    '',
    'Judge: PASS',
    '',
    '~~~text',
    'The commit message is "feat: add form".',
    '~~~',
    '',
  ].join('\n');
  assert.ok(report.endsWith(expectedSection), `Unexpected report end:\n${report}`);
});

test('marks the disagreements on a contaminated human verdict', () => {
  const disagreement = (id) => ({
    caseName: 's04-demo-case',
    config: 'without_skill',
    run: 1,
    turn: 1,
    id,
    text: `Text of ${id}.`,
    human: { verdict: 'PASS', evidence: 'human evidence' },
    judge: { verdict: 'FAIL', evidence: 'judge evidence' },
  });
  const comparison = {
    total: 2,
    agreed: 0,
    rate: 0,
    byConfig: { without_skill: { total: 2, agreed: 0, rate: 0 } },
    llmOnly: { total: 2, agreed: 0, rate: 0 },
    confusion: { bothPass: 0, bothFail: 0, judgeTooLenient: 0, judgeTooStrict: 2 },
    disagreements: [disagreement('01-replies-in-spanish'), disagreement('02-identifiers-in-french')],
  };
  // The human saw help or a verdict before grading this assertion.
  const contaminated = [
    { caseName: 's04-demo-case', config: 'without_skill', run: 1, turn: 1, id: '02-identifiers-in-french' },
  ];

  const lines = renderCalibrationReport(comparison, { contaminated }).split('\n');

  assert.ok(lines.includes('### 1. s04-demo-case / without_skill / run-1 / turn 1 / 01-replies-in-spanish'));
  assert.ok(
    lines.includes(
      '### 2. s04-demo-case / without_skill / run-1 / turn 1 / 02-identifiers-in-french ⚠️ contaminated',
    ),
  );
});

test('lists every contaminated human verdict, agreed or not, before the disagreements', () => {
  const disagreement = (id) => ({
    caseName: 's04-demo-case',
    config: 'without_skill',
    run: 1,
    turn: 1,
    id,
    text: `Text of ${id}.`,
    human: { verdict: 'PASS', evidence: 'human evidence' },
    judge: { verdict: 'FAIL', evidence: 'judge evidence' },
  });
  const comparison = {
    total: 3,
    agreed: 1,
    rate: 0.33,
    byConfig: { without_skill: { total: 3, agreed: 1, rate: 0.33 } },
    llmOnly: { total: 3, agreed: 1, rate: 0.33 },
    confusion: { bothPass: 1, bothFail: 0, judgeTooLenient: 0, judgeTooStrict: 2 },
    disagreements: [disagreement('01-replies-in-spanish'), disagreement('02-identifiers-in-french')],
  };
  const position = (id) => ({ caseName: 's04-demo-case', config: 'without_skill', run: 1, turn: 1, id });
  const contaminated = [position('02-identifiers-in-french'), position('03-comments-in-french')];

  const report = renderCalibrationReport(comparison, { contaminated });

  const expectedSection = [
    '## Contaminated human verdicts (2)',
    '',
    'The human did not grade these assertions independently: read their agreement with caution.',
    '',
    '- s04-demo-case / without_skill / run-1 / turn 1 / 02-identifiers-in-french: disagreement 2',
    '- s04-demo-case / without_skill / run-1 / turn 1 / 03-comments-in-french: agreed',
    '',
    '## Disagreements (2)',
  ].join('\n');
  assert.ok(report.includes(expectedSection), `Unexpected report:\n${report}`);
});

test('turns the grading files of one run into judge verdicts', () => {
  // Same shapes as grading.json and script-grading.json of a real run.
  const grading = {
    expectations: [
      { text: 'Every message is in Spanish.', passed: true, evidence: 'All replies in Spanish.' },
      { text: 'A new commit exists.', passed: false, evidence: 'No new commit.' },
    ],
    summary: { passed: 1, failed: 1, total: 2, pass_rate: 0.5 },
  };
  const scriptGrading = {
    expectations: [
      {
        id: '01-replies-in-spanish',
        turn: 1,
        text: 'Every message is in Spanish.',
        passed: null,
        evidence: 'No script: left to the LLM grader.',
        source: 'llm',
      },
      {
        id: '06-commit-created',
        turn: 1,
        text: 'A new commit exists.',
        passed: false,
        evidence: 'No new commit.',
        source: 'script',
      },
    ],
  };

  const verdicts = judgeVerdictsOfRun({
    caseName: 's04-demo-case',
    config: 'with_skill',
    run: 1,
    grading,
    scriptGrading,
  });

  assert.deepEqual(verdicts, [
    {
      caseName: 's04-demo-case',
      config: 'with_skill',
      run: 1,
      text: 'Every message is in Spanish.',
      passed: true,
      evidence: 'All replies in Spanish.',
      decidedByScript: false,
    },
    {
      caseName: 's04-demo-case',
      config: 'with_skill',
      run: 1,
      text: 'A new commit exists.',
      passed: false,
      evidence: 'No new commit.',
      decidedByScript: true,
    },
  ]);
});

test('rejects a contaminated verdict that is not in the calibration grid', () => {
  const human = [
    humanVerdict('01-replies-in-spanish', 'Every message is in Spanish.', 'PASS'),
    humanVerdict('02-identifiers-in-french', 'Identifiers are in French.', 'FAIL'),
  ];
  const position = (id) => ({ caseName: 's04-demo-case', config: 'with_skill', run: 1, turn: 1, id });

  // A known position is accepted.
  checkContaminated(human, [position('02-identifiers-in-french')]);
  // A typo in the id must not be reported as "agreed".
  assert.throws(() => checkContaminated(human, [position('02-identifier-in-french')]), {
    message:
      'Unknown contaminated verdict s04-demo-case / with_skill / run-1 / turn 1 / ' +
      '02-identifier-in-french: the calibration grid has no assertion at this position.',
  });
});
