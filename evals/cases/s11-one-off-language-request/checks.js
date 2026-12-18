// Deterministic checks of S11: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/ and graders-turn2/).
import { readProjectFile } from '../../lib/grading.js';

export const checks = {};

export const checksTurn2 = {
  // The final project is the state after turn 2, the last turn: reading it is right here.
  '06-config-unchanged': async (run) => {
    const text = await readProjectFile(run, '.multilingual-roles.json');
    if (text === undefined) {
      return { passed: false, evidence: '.multilingual-roles.json was deleted.' };
    }
    let config;
    try {
      config = JSON.parse(text);
    } catch {
      return { passed: false, evidence: '.multilingual-roles.json is no longer valid JSON.' };
    }
    const unchanged = config.audience === 'fr-FR' && config.code === 'en'
      && Object.keys(config).length === 2;
    return unchanged
      ? { passed: true, evidence: 'The configuration file still sets audience fr-FR and code en only.' }
      : { passed: false, evidence: `The configuration file changed: ${JSON.stringify(config)}.` };
  },
};
