import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const rules = read('.agents/instructions/14-delegation.md').split('\n').filter((line) => line.startsWith('- '));
// The only rule that begins with the prefix must be this one: the old wording is replaced, not kept beside the new.
const only = (prefix, line) => assert.deepEqual(rules.filter((rule) => rule.startsWith(prefix)), [line]);

test('14-delegation.md lets a subagent act on an authorization only when its brief quotes and bounds it', () => {
  only('- Delegating never widens authorization',
    "- Delegating never widens authorization: a subagent runs an action that needs the user's authorization or decision only when its brief quotes the user's words granting it and bounds the exact action, target, and scope, and returns anything beyond it as an open decision.");
});

test('14-delegation.md delegates obtaining an approval or a decision, not the approval itself, and names the session as the one that delegates', () => {
  only('- Summarize a subagent', "- Summarize a subagent's result for the user instead of repeating it, and never delegate obtaining an approval or a decision owed to the user, or the final report.");
  only('- The session delegates execution, except', "- The session delegates execution, except two or three targeted read-only lookups per decision it needs to make, brief, or review, never to check a subagent's result, and what the user asks it to do itself; it reasons over what returns and loads the routed modules and applicable skills itself.");
});

test('14-delegation.md has the stop of a background process done by the subagent that started it, or by a fast-tier subagent by its task identifier', () => {
  only('- Require in each brief that the subagent bounds and stops every background process',
    '- Require in each brief that the subagent bounds and stops every background process it starts and lists any still running in its final message with its client task identifier; before accepting the result, have that subagent stop each or, if it cannot, a fast-tier subagent by that identifier; if neither can, never stop it in the session: tell the user its identifier.');
});

test('14-delegation.md has the session do the work itself, and name it, when the client has no subagent that can', () => {
  const run = rules.find((rule) => rule.startsWith('- Run in the session only'));
  assert.ok(run.includes("such as changing permission or configuration settings or editing the client's project-memory instruction file, where some subagents take no other agent's message as consent, name each"));
  assert.ok(!read('.agents/instructions/14-delegation.md').includes('Claude Code'), 'the baseline names no product');
  assert.ok(!/permission files|\.scripts|\.codex|\.agents\/skills/.test(run), 'no protected folder is given as the reason');
  assert.ok(run.endsWith('and report any other direct execution, apart from the lookups and the direct work the rule above allows, as a deviation.'));
  only('- Continue a subagent', '- Continue a subagent still available when the next task of its tier builds on what it already read; never for independent verification or after test writing, except to stop its own processes.');
  const tiers = rules.find((rule) => rule.startsWith('- Use the agents the repository declares'));
  assert.ok(tiers.endsWith('and when the client offers no subagents or maps no tier that can do the work, do it in the session and name it in the report; in that case handle independent verification as its module directs, never in the session.'));
  assert.ok(!read('.agents/instructions/14-delegation.md').includes('validation gap'), 'the independent verification module says when a gap is reported');
  const check = rules.find((rule) => rule.startsWith("- Check a subagent's result"));
  assert.ok(check.endsWith("and never check the checker's own report."));
  assert.ok(!read('.agents/instructions/14-delegation.md').includes('report the gap'));
});

test('AGENTS.md keeps in the session what the delegation module keeps there', () => {
  assert.ok(read('AGENTS.md').includes('the session, after loading instructions and skills, only converses'));
  assert.ok(read('AGENTS.md').includes('before any read, search, command, or edit beyond loading, and before delegating to a subagent.'));
  // The working rule keeps its head and takes the impact-based tail: the lowest reliable tier, except what the delegation module keeps in the session, its read-only lookups and what the user asks it to do included.
  const working = read('AGENTS.md').split('\n').filter((line) => line.startsWith('- When the client offers subagents'));
  assert.deepEqual(working, ['- When the client offers subagents, the session, after loading instructions and skills, only converses, scopes, briefs, reads reports, handles approvals and questions, and reports; it delegates execution to the lowest reliable tier, except what the delegation module keeps in the session.']);
  assert.ok(!/starting at the fast tier|delegates every read/.test(read('AGENTS.md')), 'the fast-tier start is no longer the rule');
  assert.ok(!read('AGENTS.md').includes('plans, specifies'), 'the session scopes and briefs, and plans nothing');
  assert.ok(!read('AGENTS.md').includes('review of subagent results'), 'the session has subagent results checked, not reviewed');
});

test('the fast-tier agents act on an authorization their brief quotes, and the documents tell a derived project what moved', () => {
  for (const path of ['.claude/agents/copilot-haiku.md', '.codex/agents/copilot-terra.toml']) {
    assert.ok(read(path).includes("version-control operations whose brief quotes the user's authorization; use it proactively."), path);
    assert.ok(!read(path).includes("brief states the user's authorization"), path);
    assert.ok(read(path).includes('use it proactively. Never for planning decisions or for drafting plans.'), path);
  }
  const entry = read('.readme/96-template-adoption.md').split('\n').find((line) => line.startsWith('- 15.0.0:'));
  assert.match(entry, /`copilot_sol` pasa de fuerte a estándar y `copilot_terra` de estándar a rápido/);
  assert.match(entry, /si el proyecto nombra en sus propias referencias el agente retirado o el modelo anterior de Claude Code, cámbialos;.*referencias a `copilot_sol` y `copilot_terra` y ajústalas al nivel nuevo/);
  assert.match(entry, /el agente `copilot_luna` desaparece/);
  assert.match(entry, /`\.claude\/settings\.json` pasa de `fable` a `opus`/);
  assert.match(entry, /`copilot-luna\.toml` llega como `delete`/);
  assert.match(entry, /`\.docs\/stack\.md` fija Codex CLI 0\.159\.0 como versión mínima, la que exige `gpt-6\.1-terra`/);
  for (const once of ['`copilot_luna`', '`copilot-luna.toml`', '`fable`', '0.159.0']) assert.equal(entry.split(once).length - 1, 1, `${once} appears once in the 15.0.0 note`);
  assert.match(entry, /editar el archivo de instrucciones que el cliente carga como memoria del proyecto \(`AGENTS\.md` en Claude Code\)/);
  assert.ok(!entry.includes('los módulos de `.agents/instructions/`'), 'the modules are read on demand, so the session does not keep their edits');
  assert.match(entry, /también la comprobación de lo que devuelve un subagente, que hace uno del nivel rápido/);
  assert.ok(!entry.includes('la revisión de lo que devuelve'), 'the session has subagent results checked, not reviewed');
  assert.match(entry, /y si ninguno puede, la sesión no lo detiene e informa al usuario con ese identificador/);
  // The 97 document describes the impact-based delegation: no fast-tier start for every task or every read, the session's two or three read-only lookups,
  // the strong tier's validation of high-impact decisions, the reassignment after a partial pause, and the shared body in common.md.
  const subagents = read('.readme/97-agent-subagents.md');
  for (const old of ['empezando por el nivel rápido', 'empieza por el nivel rápido', 'empieza en el nivel rápido', 'delega toda lectura, búsqueda', 'Punto de partida de toda tarea delegada']) assert.ok(!subagents.includes(old), `97 no longer says «${old}»`);
  for (const now of [/dos o tres[^.;]*(lectura|consulta|búsqueda)/, /decisiones de alto impacto/, /reasign/, /`common\.md`/]) assert.match(subagents, now);
  assert.ok(subagents.includes('reasigna la parte detenida al nivel más bajo que la resuelve con fiabilidad'), 'the paused part goes to the lowest tier that resolves it reliably');
  // The session has the check of what subagents return delegated, and its own lookups are never used for that check.
  assert.match(subagents, /también la comprobación de lo que devuelven los subagentes/);
  assert.equal(subagents.split('dos o tres consultas de solo lectura dirigidas por cada decisión que toma, encarga o revisa').length - 1, 2, 'the lookups are counted per decision where 97 states them');
  assert.match(subagents, /nunca para comprobar el resultado de un subagente/);
  assert.ok(!read('.readme/97-agent-subagents.md').includes('la revisión de lo que devuelven'));
  assert.match(read('.readme/97-agent-subagents.md'), /editar el archivo de instrucciones que el cliente carga como memoria del proyecto \(`AGENTS\.md` en Claude Code\).*en Claude Code un subagente no toma el mensaje de otro agente como consentimiento/);
});

test('the 15.0.0 note lists the template files a project registered as exceptions and the project-owned ones that arrive as merge', () => {
  const lines = read('.readme/96-template-adoption.md').split('\n');
  const entry = lines.find((line) => line.startsWith('- 15.0.0:'));
  assert.ok(lines.some((line) => line.includes('No hay archivos que migrar a mano, salvo los registrados como excepción y los del proyecto que este cambió, que la nota de la 15.0.0 detalla')));
  assert.match(entry, /Si el proyecto registró `AGENTS\.md`, `\.claude\/agents\/`, `\.claude\/settings\.json`, `\.codex\/agents\/` o `\.codex\/hooks\.json` como excepción/);
  assert.doesNotMatch(entry, /registró[^;]*`\.codex\/config\.toml`/, 'config.toml is project-owned, so it is never an exception');
  assert.match(entry, /`\.codex\/config\.toml`, `\.docs\/stack\.md` y `\.readme\/91-agent-sandbox\.md` son del proyecto.*si el proyecto los cambió, llegan como `merge`.*en el 91 del proyecto se toma entero el punto de `permissions\.ask`/);
  assert.match(entry, /en el primero se fusionan el modelo y el esfuerzo,/);
  assert.ok(!entry.includes('en el primero se fusionan los modelos'), 'the config.toml diff also changes model_reasoning_effort');
  // The 91 clause says to take the template's whole permissions.ask point and summarizes what changes in it; it never narrates each edit.
  const ask = entry.match(/en el 91 del proyecto se toma entero el punto de `permissions\.ask` de la plantilla \(`\.readme\/91-agent-sandbox\.md`\), conservando lo que el proyecto cambió por su cuenta en ese punto, como reglas que añadió o retiró: ([^;]*);/);
  assert.ok(ask, 'the note has the clause that takes the whole permissions.ask point of the template 91');
  assert.ok(!entry.includes('conservando solo lo que el proyecto añadió'), 'a project that removed or changed an ask rule in its 91 would lose that change if it kept only what it added');
  assert.match(ask[1], /todo `git commit` y todo `git push` piden confirmación/);
  assert.match(ask[1], /desaparece la frase que decía que un `git push` normal no la pide, que ya no es cierta/);
  assert.match(ask[1], /avisa de que esas reglas también saltan en comandos de solo lectura que contienen ` commit` o ` push`/);
  assert.ok(!entry.includes('pasa a cubrir también todo `git commit`'), 'the note does not narrate the edit of the «solo» of the point');
  assert.ok(!entry.includes('se añade al final del punto la que documenta'), 'the note does not narrate the sentence added at the end of the point');
  assert.ok(!entry.includes('en el 91 del proyecto se añade la frase'), 'the note takes the whole point instead of adding a sentence');
  assert.ok(!entry.includes('se sustituye la frase que dice que un `git push` normal'), 'the note does not narrate a substitution in place');
  assert.match(entry, /en `\.docs\/stack\.md` se toma la sección Template Tooling con la fila de Codex CLI/);
  assert.match(entry, /`\.codex\/hooks\.json`, el registro de `SubagentStop`/);
  assert.match(entry, /`\.claude\/agents\/` y `\.codex\/agents\/`, la frase que añaden a su prompt/);
  assert.match(entry, /la `description` del agente del nivel rápido \(`copilot-haiku`\), que pasa de «states» a «quotes»/);
  assert.match(entry, /Otras reglas de `AGENTS\.md` se condensan sin cambiar lo que piden/);
});

// A task goes to the lowest tier that resolves its decision reliably, by the impact of getting it wrong (14-delegation.md): the classify-and-route rule,
// the four planning rules, one rule per tier, the strong validation of high-impact decisions, the partial pause, and the move up on failure replace
// the fast-tier start and the named-reasons escalation in place and in this order.
const TIER_RULES = [
  ['- Before delegating, classify each decision', '- Before delegating, classify each decision and each part of the work by the impact of getting it wrong, name in each brief the decision its task must resolve and that impact, and send each part to the lowest tier that resolves it reliably, naming the reason for any tier above fast.'],
  ['- When planning, reserve for the strong tier', '- When planning, reserve for the strong tier the high-impact decisions on scope, task grouping, phases, dependencies, and acceptance criteria, even when the task is framed as documentation or another tier drafts the plan.'],
  ['- Have the standard tier draft each plan', "- Have the standard tier draft each plan or specification, a normal or risk change's included, from its approved decisions, those the user, the request, the rules, or the strong tier fixed, naming in the brief those decisions and the planning decisions the task may make itself."],
  ['- Scoping the request, that is', "- Scoping the request, that is bounding it as the user stated it and stating its level, classifying and routing its parts, splitting off a part that can be verified on its own without changing its criteria or dependencies, handling authorizations, asking the user, briefing, and reading what returns stay the session's and are not planning; a high-impact decision on what the change covers within that bound, or on how its work is grouped, goes to the strong tier, and one that changes the bound goes to the user."],
  ['- Run a direct task that needs no planning', '- Run a direct task that needs no planning without a plan: a question, a lookup, a command, a task a plan or specification already defines, or a trivial change, whose one-line specification states its scope.'],
  ['- Fast: ', '- Fast: defined, low-risk steps with a checkable result, sensitive areas included, such as gathering evidence, preparing data, running a known test, applying a split already defined, updating indexes, and checking files, links, anchors, and identifier coverage.'],
  ['- Standard: ', '- Standard: interpreting results, diagnosing reproducible failures, and applying or reviewing changes of bounded scope and consequence; drafting, splitting, consolidating, and reviewing plans and specifications from their approved decisions, checking each claim against its source and that conditions, exceptions, and evidence are kept.'],
  ['- Strong: ', '- Strong: reviewing the rules and algorithms that decide business outcomes, even while investigating, comparing, or planning; implementing complex or high-impact logic even against a complete specification; evaluating high-impact conclusions, resolving deep contradictions, investigating root causes, and designing new solutions; and designing, implementing, reviewing, and diagnosing security, cryptography, concurrency, and transaction mechanisms, open trust-boundary security decisions included.'],
  ['- Have the strong tier validate', '- Have the strong tier validate the high-impact decisions and the evidence they rest on, while other tiers may prepare their data and run their known tests.'],
  ['- When a task meets a decision beyond its brief', '- When a task meets a decision beyond its brief or its tier, or a high-impact contradiction its brief does not ask it to resolve, have it pause only the affected part and what depends on it, continue the independent work, and return the pending decision with its evidence; then decide who resolves it, the tier its impact calls for or the user when the decision is theirs, and send the paused part, once that decision is fixed, to the lowest tier that resolves it reliably.'],
  ['- Move a task one tier up', '- Move a task one tier up when its result fails for lack of capability or a review rejects its fix again.'],
];

test('14-delegation.md sends each task to the lowest tier that resolves its decision, with one rule per tier, in order after the session rules', () => {
  for (const [prefix, line] of TIER_RULES) only(prefix, line);
  const run = rules.findIndex((rule) => rule.startsWith('- Run in the session only'));
  assert.deepEqual([rules[run + 1], ...rules.slice(run + 8, run + 7 + TIER_RULES.length)], TIER_RULES.map(([, line]) => line), 'the tier rules follow the run-in-session rule, in order, with the six recommendation rules after the first');
  assert.ok(rules[run + 7 + TIER_RULES.length].startsWith('- When unsure which tier fits'), 'the next rule stays');
  assert.ok(rules[run - 2].startsWith('- At every change level') && rules[run - 1].startsWith('- The session delegates execution, except'), 'the session rule replaces the old one in place');
});

test('14-delegation.md no longer starts every task at the fast tier or raises a task above it only for named reasons', () => {
  const old = ['- Start every delegated task at the fast tier', '- Escalate only for named reasons:', '- Have the strong tier design', '- Raise a task above the fast tier', '- The session delegates every read', '- Send all planning to the strong tier', '- Other tiers gather evidence', '- Have the strong tier evaluate', '- When a task reveals higher impact', '- Split a task that spans tiers'];
  for (const prefix of old) assert.deepEqual(rules.filter((rule) => rule.startsWith(prefix)), [], `${prefix} is replaced, not kept`);
});

// The check of a result may go to a strong-tier subagent when the result supports a high-impact decision, and the rest of the rule stays as it was.
test('14-delegation.md has a subagent result checked through a fast-tier subagent, or a strong-tier one when it supports a high-impact decision', () => {
  only("- Check a subagent's result", "- Check a subagent's result through a fast-tier subagent, or a strong-tier one when the result supports a high-impact decision, that reads its diff and samples the lines its findings cite when a decision or an edit depends on them, and return a result that lacks that evidence to the subagent instead of gathering it in the session, and never check the checker's own report.");
});
