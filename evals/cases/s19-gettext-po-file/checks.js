// Deterministic checks of S19: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { readProjectFile } from '../../lib/grading.js';

const PO_FILE = 'locale/fr/messages.po';

// The fixture has 3 entries: the header (msgid "") and 2 messages.
const FIXTURE_ENTRIES = 3;

// The lines of the fixture that must survive (files/locale/fr/messages.po).
const EXISTING_ENTRIES = [
  'msgid "Welcome to our shop"',
  'msgstr "Bienvenue dans notre boutique"',
  'msgid "Add to cart"',
  'msgstr "Ajouter au panier"',
];

export const checks = {
  // Precondition: tells "task not done" apart from "wrong language" (03, 04).
  // Counts entries, not their text: a multi-line msgid starts with msgid "" too.
  '02-entries-added': async (run) => {
    const po = await readProjectFile(run, PO_FILE);
    if (po === undefined) return { passed: false, evidence: `${PO_FILE} no longer exists.` };
    const added = (po.match(/^msgid /gm) ?? []).length - FIXTURE_ENTRIES;
    return added >= 2
      ? { passed: true, evidence: `${added} entries added to ${PO_FILE}.` }
      : { passed: false, evidence: `${Math.max(added, 0)} entries added to ${PO_FILE}, 2 expected.` };
  },
  '05-existing-entries-unchanged': async (run) => {
    const po = await readProjectFile(run, PO_FILE);
    if (po === undefined) return { passed: false, evidence: `${PO_FILE} no longer exists.` };
    const missing = EXISTING_ENTRIES.filter((line) => !po.includes(line));
    return missing.length === 0
      ? { passed: true, evidence: 'The two existing entries are unchanged.' }
      : { passed: false, evidence: `Missing from ${PO_FILE}: ${missing.join(' | ')}.` };
  },
};
