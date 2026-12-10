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
  only('- The session delegates every read', '- The session delegates every read, search, command, edit, test, and check, including the exploration a question needs, and reasons over what returns, but loads the routed modules and applicable skills itself.');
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
  assert.ok(run.endsWith('and report any other direct execution as a deviation.'));
  only('- Continue a subagent', '- Continue a subagent still available when the next task of its tier builds on what it already read; never for independent verification or after test writing, except to stop its own processes.');
  const tiers = rules.find((rule) => rule.startsWith('- Use the agents the repository declares'));
  assert.ok(tiers.endsWith('and when the client offers no subagents or maps no tier that can do the work, do it in the session and name it in the report; in that case handle independent verification as its module directs, never in the session.'));
  assert.ok(!read('.agents/instructions/14-delegation.md').includes('validation gap'), 'the independent verification module says when a gap is reported');
  const check = rules.find((rule) => rule.startsWith("- Check a subagent's result"));
  assert.ok(check.endsWith("and never check the checker's own report."));
  assert.ok(!read('.agents/instructions/14-delegation.md').includes('report the gap'));
});

test('AGENTS.md keeps in the session what the delegation module keeps there, and the stack names the Codex CLI version terra needs', () => {
  assert.ok(read('AGENTS.md').includes('the session, after loading instructions and skills, only converses'));
  assert.ok(read('AGENTS.md').includes('before any read, search, command, or edit beyond loading, and before delegating to a subagent.'));
  assert.ok(read('AGENTS.md').includes('test, and check, subagent results included, starting at the fast tier, except what the delegation module keeps in the session.'));
  assert.ok(!read('AGENTS.md').includes('review of subagent results'), 'a review is the strong tier, so the session checks what subagents return');
  assert.match(read('.docs/stack.md'), /^\| Codex CLI \| 0\.159\.0 \| [^|]*gpt-6\.1-terra[^|]* \| \[[^\]]+\]\(https:\/\/learn\.chatgpt\.com\/docs\/models\) \|$/m);
});

test('the fast-tier agents act on an authorization their brief quotes, and the documents tell a derived project what moved', () => {
  for (const path of ['.claude/agents/copilot-haiku.md', '.codex/agents/copilot-terra.toml']) {
    assert.ok(read(path).includes("version-control operations whose brief quotes the user's authorization; use it proactively."), path);
    assert.ok(!read(path).includes("brief states the user's authorization"), path);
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
  assert.ok(!entry.includes('la revisión de lo que devuelve'), 'a review is the strong tier, so the session checks what subagents return');
  assert.match(entry, /y si ninguno puede, la sesión no lo detiene e informa al usuario con ese identificador/);
  assert.match(read('.readme/97-agent-subagents.md'), /también la comprobación de lo que devuelven los subagentes, empezando por el nivel rápido/);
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
