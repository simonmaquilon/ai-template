import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './support.mjs';

// When planning, the strong tier takes the high-impact decisions and the standard tier drafts from the approved ones (14-delegation.md): the session defines
// the scope and briefs, splits off the work that can be verified on its own, and a task pauses only the part a decision beyond its brief affects; the workflow,
// documents, and pending-work modules and the documents that map the tiers say the same. The planning rules themselves, the tier descriptions, and the shared
// body of the agents are pinned in delegation-authorization-rules.test.mjs and copilot-agents.test.mjs.
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const lines = (module) => read(`.agents/instructions/${module}`).split('\n');
const count = (text, part) => text.split(part).length - 1;
// The only rule of a module that begins with the prefix must be this one: the old wording is replaced, not kept beside the new.
const only = (module, prefix, line) => assert.deepEqual(lines(module).filter((rule) => rule.startsWith(prefix)), [line]);
// The line right after the one that starts with the prefix.
const follows = (module, prefix, line) => assert.equal(lines(module)[lines(module).findIndex((rule) => rule.startsWith(prefix)) + 1], line);

test('14-delegation.md has the session define the scope and brief, and keeps planning out of the copy and the brief', () => {
  only('14-delegation.md', '- At every change level', '- At every change level, and for questions, the session reasons, answers, decides, defines the scope, briefs subagents, reads what they return, handles approvals and questions to the user, and reports.');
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

test('97-agent-subagents.md reserves the high-impact planning decisions to the strong tier, has the standard tier draft, and pauses only the affected part', () => {
  const doc = read('.readme/97-agent-subagents.md');
  assert.ok(!doc.includes('toda planificación'), 'planning is no longer sent whole to the strong tier');
  assert.equal(count(doc, 'con las decisiones de planificación de alto impacto reservadas al nivel fuerte'), 1, 'the opening paragraph');
  assert.ok(doc.includes('lo redacta el nivel estándar según sus decisiones aprobadas'));
  assert.ok(doc.includes('detiene solo la parte afectada y lo que depende de ella, sigue con el trabajo independiente'));
  assert.ok(doc.includes('nunca para planificar, para la verificación independiente'));
  assert.ok(!/planifica, escribe la especificación|decisión crítica/.test(doc), 'the session no longer plans, and decisions are high-impact, not critical');
});

test('14-delegation.md splits off the work that can be verified on its own, right after the rule on taking the higher tier when unsure', () => {
  const split = '- Split off the standard and mechanical work that can be verified on its own, even from a strong-tier task, and send each part to its tier, unless that part is at most two tool calls; send parts that cannot be separated to the highest tier any of them needs, never weakening independent verification or an authorization control.';
  only('14-delegation.md', '- Split ', split);
  follows('14-delegation.md', '- When unsure which tier fits', split);
});

test('98-agent-test-automation.md has the figures of a report checked by a fast-tier subagent, or a strong-tier one for a high-impact decision', () => {
  assert.ok(read('.readme/98-agent-test-automation.md').includes('un subagente del nivel rápido, o del fuerte cuando respaldan una decisión de alto impacto, las comprueba contra la salida que el informe cita'));
});
