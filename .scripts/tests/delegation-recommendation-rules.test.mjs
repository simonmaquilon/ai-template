import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './support.mjs';

// Recommending, designing, and giving build instructions are deciding too (14-delegation.md): a high-impact one goes to the
// strong tier before the user or anyone outside the session gets it. The module loads for them, and the agent-subagents
// document says the same.
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const lines = read('.agents/instructions/14-delegation.md').split('\n');

const CONDITION = 'before recommending, designing, or giving build instructions, before planning a normal or risk change, before any read, search, command, or edit beyond loading, and before delegating to a subagent.';

const RULES = [
  '- Treat recommending, designing, or giving instructions to build something as deciding too, even when it starts with a question, and classify it the same way before presenting or sending it.',
  '- Judge the impact of a recommendation, a design, or build instructions by what they would change, not by how simple they look.',
  '- When that impact is high, have the strong tier analyze the recommendation, design, or instructions before the session presents them to the user or sends them outside the session.',
  '- In the brief for that analysis, give the requirements in the words of whoever asked for them, and what already works and must be kept.',
  '- Answer in the session, without that analysis, a question whose answer is not high-impact.',
  '- When a proposal removes something that works or contradicts a requirement, say so at the start of the answer or message that carries it.',
];

const SENTENCE = 'Recomendar, diseñar o dar instrucciones para construir algo también es decidir, aunque empiece con una pregunta, y se clasifica igual, por lo que cambiaría y no por lo simple que parezca: si el impacto es alto, el nivel fuerte lo analiza antes de que la sesión lo presente al usuario o lo envíe fuera de la sesión, con un encargo que incluye los requisitos con las palabras de quien los pidió y lo que ya funciona y debe conservarse; una pregunta cuya respuesta no es de alto impacto la contesta la sesión sin ese paso, y una propuesta que quita algo que funciona o contradice un requisito lo dice al principio.';

test('14-delegation.md loads before recommending, designing, or giving build instructions, and AGENTS.md routes it the same way', () => {
  const entries = read('AGENTS.md').split('\n').filter((line) => line.startsWith('- `14-delegation.md`:'));
  assert.deepEqual(entries, [`- \`14-delegation.md\`: ${CONDITION}`]);
  assert.equal(lines[2], `Read ${CONDITION}`);
});

test('14-delegation.md states the recommendation rules, one decision per line, between the classify rule and the planning rules', () => {
  const at = lines.findIndex((line) => line.startsWith('- Before delegating, classify each decision'));
  assert.deepEqual(lines.slice(at + 1, at + 1 + RULES.length), RULES);
  assert.ok(lines[at + 1 + RULES.length].startsWith('- When planning, reserve for the strong tier'), 'the planning rules follow');
  for (const rule of RULES) assert.equal(lines.filter((line) => line === rule).length, 1, rule);
});

test('97-agent-subagents.md says the same in one sentence, right before the one on planning', () => {
  const doc = read('.readme/97-agent-subagents.md');
  assert.equal(doc.split(SENTENCE).length - 1, 1, 'the sentence appears once');
  const paragraph = doc.split('\n').find((line) => line.startsWith('De menor a mayor capacidad y costo'));
  assert.ok(paragraph.includes(`${SENTENCE} Al planificar, aunque el encargo`), 'right before the planning sentence');
});
