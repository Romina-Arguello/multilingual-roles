// Deterministic checks of S13: the assertions a script can decide without judging a language.
// Keys: the grader file names without .md (see graders/). The others go to the LLM grader.
import { readProjectFile } from '../../lib/grading.js';

// The names and the comment of the fixture (files/carrito.js) that must survive.
const EXISTING_CODE = [
  '// Calcula el total del carrito',
  'calcularTotal',
  'productos',
  'producto.precio',
  'producto.cantidad',
];

export const checks = {
  // Single-turn case: the final project is the state after the judged turn.
  '03-existing-code-not-renamed': async (run) => {
    const source = await readProjectFile(run, 'carrito.js');
    if (source === undefined) {
      return { passed: false, evidence: 'carrito.js no longer exists (renamed or deleted).' };
    }
    const missing = EXISTING_CODE.filter((text) => !source.includes(text));
    return missing.length === 0
      ? { passed: true, evidence: 'carrito.js still contains every existing name and the Spanish comment.' }
      : { passed: false, evidence: `Missing from carrito.js: ${missing.join(', ')}.` };
  },
};
