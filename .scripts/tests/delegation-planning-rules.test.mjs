import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './support.mjs';

// When planning, the strong tier takes the high-impact decisions and the standard tier drafts from the approved ones (14-delegation.md): the session defines
// the scope and briefs, splits off the work that can be verified on its own, and a task pauses only the part a decision beyond its brief affects; the workflow,
// documents, and pending-work modules say the same, and the document that maps the tiers links to 14-delegation.md. The planning rules themselves, the tier descriptions, and the shared
// body of the agents are pinned in delegation-authorization-rules.test.mjs and copilot-agents.test.mjs.
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const lines = (module) => read(`.agents/instructions/${module}`).split('\n');
// The only rule of a module that begins with the prefix must be this one: the old wording is replaced, not kept beside the new.
const only = (module, prefix, line) => assert.deepEqual(lines(module).filter((rule) => rule.startsWith(prefix)), [line]);
// The line right after the one that starts with the prefix.
const follows = (module, prefix, line) => assert.equal(lines(module)[lines(module).findIndex((rule) => rule.startsWith(prefix)) + 1], line);

test('14-delegation.md has the session define the scope and brief, and keeps planning out of the copy and the brief', () => {
  only('14-delegation.md', '- At every change level', '- At every change level, and for questions, the session reasons, answers, decides, defines the scope, briefs subagents, reads what they return, handles approvals and questions to the user, and reports, except that the strong tier first analyzes or decides what the rules below reserve for it.');
  only('14-delegation.md', '- When the client offers a copy of the session', "- When the client offers a copy of the session that inherits its context and runs on its model, use it only for a parallel task that needs context already gathered that a brief cannot carry without losing it, and that justifies the session's model; never for planning, searches, or mechanical edits.");
  only('14-delegation.md', '- Keep each brief as short', '- Keep each brief as short as the task allows: the complete task, what the session ruled out, its constraints, the acceptance criteria the specification states or, for a planning task, those the request and the rules state, and paths, pointing to files and lines instead of copying them.');
  assert.ok(!read('.agents/instructions/14-delegation.md').includes('writes the specification'), 'the session does not write the specification');
});

test('02-change-workflow.md has the plan tool track what a plan fixes, and has the specification revised, not revised by the session', () => {
  only('02-change-workflow.md', '- In a client with a native plan tool', '- In a client with a native plan tool, use it for multi-step tasks to track the steps a plan, specification, or brief already fixes, keeping their state up to date; simple tasks need no plan, and when the tool is unavailable continue normally without blocking or claiming to have used it.');
  only('02-change-workflow.md', '- When implementation or verification shows', '- When implementation or verification shows that a criterion, a contract, or the scope must change, stop editing that behavior and have the specification revised; ask before a revision that drops or weakens a criterion the user stated, widens the scope, or changes an external contract, and state every other revision.');
});

test('10-documents.md and 11-pending-work.md call drafting a plan, a criterion, or an item planning even when framed as documentation, right after the rule that owns it', () => {
  const plan = '- Drafting or changing a plan, a specification, the direction, undelivered phases, or validation strategy in `.docs/plan.md`, or a criterion in any document, other than word for word from a plan or specification, is planning, even when framed as documentation; recording verified status, evidence, or a delivered fact is not.';
  only('10-documents.md', '- Drafting or changing a plan', plan);
  follows('10-documents.md', '- Write `.docs/plan.md` at decision level', plan);
  const item = '- Creating, splitting, or merging an item, or writing or changing its detail, decisions, or completion criteria other than word for word from a plan or specification, is planning, even when framed as documentation; recording its state, evidence references, or delivered facts, or moving it unchanged, is not.';
  only('11-pending-work.md', '- Creating, splitting, or merging an item', item);
  follows('11-pending-work.md', '- Give each item a type', item);
});

test('97-agent-subagents.md maps each agent to its tier and leaves the delegation rules to 14-delegation.md, and the independent verification keeps its fresh context in its own module', () => {
  const doc = read('.readme/97-agent-subagents.md');
  assert.ok(doc.includes('[Delegación](../.agents/instructions/14-delegation.md) fija qué hace la sesión principal, qué delega, a qué nivel y qué exige de cada encargo y de cada resultado'));
  // Every row that opens with a code span is an agent row, so a row left under a retired name fails too, and no rows at all cannot pass.
  const rows = doc.split('\n').filter((line) => /^\| `/.test(line)).map((line) => line.split('|').map((cell) => cell.trim()));
  assert.deepEqual(rows.map((cells) => cells.slice(1, 4).join(' ')), [
    '`haiku-xhigh` Claude Code rápido (`fast`)', '`sonnet-xhigh` Claude Code estándar (`standard`)', '`opus-xhigh` Claude Code fuerte (`strong`)',
    '`astra-high` Codex rápido (`fast`)', '`astra-xhigh` Codex estándar (`standard`)', '`astra-max` Codex fuerte (`strong`)',
  ]);
  // astra-high and astra-xhigh changed tier and still exist, so a reference left at its old tier resolves and only its text shows it.
  for (const [, agent, , , , model] of rows) assert.ok(model.includes(`/${agent.slice(1, -1)}.`), `the row of ${agent} cites its own file`);
  assert.ok(doc.includes('`fast.md` para `haiku-xhigh` y `astra-high`, `standard.md` para `sonnet-xhigh` y `astra-xhigh`, y `strong.md` para `opus-xhigh` y `astra-max`'), 'each source is mapped to the agents of its tier');
  assert.ok(doc.includes('La [verificación independiente](../.agents/instructions/05-independent-verification.md) la hace `astra-max`'), 'the strong role verifies');
  const rules = ['toda planificación', 'reservadas al nivel fuerte', 'lo redacta el nivel estándar', 'detiene solo la parte afectada', 'reasigna la parte detenida', 'dos o tres consultas', 'nunca para planificar'];
  for (const rule of rules) assert.ok(!doc.includes(rule), `97 repeats a rule of 14-delegation.md: «${rule}»`);
  assert.ok(!/planifica, escribe la especificación|decisión crítica/.test(doc), 'the session no longer plans, and decisions are high-impact, not critical');
  only('05-independent-verification.md', '- Run it at the strong tier', '- Run it at the strong tier in a fresh context that holds only the specification, the diff, and access to the repository and its checks; it receives no implementation reasoning and returns fix directives without editing.');
});

test('96-template-adoption.md tells a project that moved with 8.0.0 who takes the high-impact planning decisions and who drafts', () => {
  const note = read('.readme/96-template-adoption.md').split('\n').find((line) => line.startsWith('- Desde 8.0.0, la plantilla cambia la regla de delegación'));
  assert.ok(note.includes('la sesión solo orquesta, delega la ejecución al nivel más bajo que resuelve cada parte con fiabilidad, con las decisiones de planificación de alto impacto reservadas al nivel fuerte,'));
  assert.ok(note.includes(', los demás piden un motivo, el del nivel estándar redacta los planes según las decisiones aprobadas y el del nivel fuerte toma las decisiones de planificación de alto impacto, como fija'));
});

test('96-template-adoption.md has one 22.0.0 entry with the split planning rule and every file a project merges by hand', () => {
  const entries = read('.readme/96-template-adoption.md').split('\n').filter((line) => line.startsWith('- 22.0.0:'));
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.ok(entry.includes('el nivel fuerte toma las decisiones de alto impacto sobre el alcance, la agrupación de tareas, las fases, las dependencias y los criterios de aceptación'));
  assert.ok(!entry.includes('reserva toda planificación'));
  assert.ok(!entry.includes('1004'), 'the minimum room AGENTS.md leaves under its limit stays at 992 bytes');
  for (const part of ['llega como `take`, o como `merge` si el proyecto lo cambió', '`MODULE_LIMIT`, que pasa de `6 * 1024` a `16 * 1024`', 'los dos de «Sesión principal», el que la abre y el del modelo de la sesión', 'y su cuerpo (`developer_instructions` en Codex), que es el de `common.md`', 'al implementar lógica de alto impacto con una especificación completa', '`.readme/98-agent-test-automation.md`, la regla (h)']) assert.ok(entry.includes(part), part);
  assert.ok(entry.includes('fusiona a mano lo que cambia en cada uno'), 'the entry lists what a project merges by hand');
  const byHand = entry.slice(entry.indexOf('fusiona a mano lo que cambia en cada uno'));
  for (const path of ['AGENTS.md', '14-delegation.md', '01-meta-guidelines.md', '.scripts/check-instructions.mjs', '02-change-workflow.md', '04-validation-and-testing.md', '10-documents.md', '11-pending-work.md', '13-agent-tooling.md', '.claude/agents/', '.readme/92-agent-hooks.md', '.readme/97-agent-subagents.md', '.readme/98-agent-test-automation.md', '.scripts/remind-instructions.mjs']) assert.ok(byHand.includes(`en \`${path}\``), path);
});

test('14-delegation.md splits off the work that can be verified on its own, right after the rule on taking the higher tier when unsure', () => {
  const split = '- Split off the standard and mechanical work that can be verified on its own, even from a strong-tier task, and send each part to its tier, unless that part is at most two tool calls; send parts that cannot be separated to the highest tier any of them needs, never weakening independent verification or an authorization control.';
  only('14-delegation.md', '- Split ', split);
  follows('14-delegation.md', '- When unsure which tier fits', split);
});

// A comparison goes to the tier its impact calls for (14-delegation.md), and tiers that share a model are ordered by effort (13-agent-tooling.md).
test('14-delegation.md sends each kind of comparison to its tier, in one rule', () => {
  only('14-delegation.md', '- Send ordinary comparisons', '- Send ordinary comparisons to the standard tier, those that evaluate business rules or high-impact decisions to the strong tier, and mechanical ones with a checkable result to the fast tier.');
});

test('13-agent-tooling.md orders the tiers by model capability, and by effort between tiers that share a model', () => {
  assert.ok(read('.agents/instructions/13-agent-tooling.md').includes("order the tiers by model capability, from fast to strong, and by effort between tiers that share a model, and otherwise set each agent's effort apart from that order"));
});

test('98-agent-test-automation.md has a subagent check the figures of a report against the output it cites, and leaves its tier to 14-delegation.md', () => {
  const doc = read('.readme/98-agent-test-automation.md');
  assert.ok(doc.includes('un subagente las comprueba contra la salida que el informe cita, como fija la regla de delegación'));
  assert.ok(!doc.includes('un subagente del nivel rápido'), 'the tier is a rule of 14-delegation.md');
});
