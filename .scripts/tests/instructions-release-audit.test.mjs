// The consistency audit that precedes a release of the maintained template, and the review that precedes a commit: the rules
// of 12-version-control.md that govern them, which name no other module and no tool, and the publishing document that
// describes the procedure.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const text = (...path) => readFileSync(join(ROOT, ...path), 'utf8');
const rules = (body) => body.split('\n').filter((line) => line.startsWith('- '));
const module12 = text('.agents', 'instructions', '12-version-control.md');
const find = (...patterns) => rules(module12).filter((line) => patterns.every((pattern) => pattern.test(line)));
const publishing = () => {
  const doc = text('.readme', '94-template-ci.md');
  return doc.slice(doc.indexOf('## Publicar una versión'));
};
const brief = [
  'Realiza una revisión integral de la plantilla y de todo su ecosistema de configuración y desarrollo, incluyendo hooks, skills, instrucciones, agentes, `AGENTS.md` y demás archivos relacionados.',
  'Evalúa sus responsabilidades, dependencias, jerarquías e interacciones. Identifica inconsistencias, contradicciones, redundancias, ambigüedades, solapamientos y vacíos, e informa de ellos.',
  'Comprueba que todos los componentes estén correctamente articulados, sincronizados y alineados bajo criterios comunes, respetando sus responsabilidades específicas.',
  'El objetivo es una plantilla limpia, consistente, coherente y mantenible, completamente preparada para el desarrollo de software, sin conflictos entre instrucciones, divergencias de implementación ni comportamientos inesperados.',
  'Comprueba además el nivel de la versión que te propone quien prepara la release: para cada cambio desde la última release, indica con su razón si obliga a un proyecto derivado a migrar algo, si añade algo compatible o si no hace ninguna de las dos cosas, y confirma que la versión propuesta toma el nivel más alto de esos cambios, según `12-version-control.md`.',
  'Separa tu veredicto en dos grupos. Bloqueantes: cada hallazgo que, en un proyecto derivado que adopta o usa la versión, haga fallar un paso o una comprobación, provoque un rechazo, pida confirmación sin motivo o exija un paso que `.readme/96-template-adoption.md` no da, aunque sea anterior a los cambios de la release o quede fuera de su alcance; ese documento es la referencia de lo que el proyecto derivado debe poder hacer, y no cuenta una protección deliberada que la plantilla documenta, como el sandbox que impide escribir en `.scripts/` y exige restaurar con la aprobación del usuario. Notas: todas las demás observaciones.',
];

test('a rule has an agent in a clean context that wrote none of the release changes audit the template read-only before the version is raised', () => {
  const [rule, ...extra] = find(/maintained template/, /before raising/, /clean context/, /wrote none of its changes/, /read-only/);
  assert.ok(rule && extra.length === 0);
  assert.match(rule, /the whole template and its configuration/);
});

test('the audit rule names every component of the template and its configuration', () => {
  const [rule] = find(/maintained template/, /before raising/, /read-only/);
  assert.ok(rule, 'falta la regla de auditoría');
  for (const component of ['`AGENTS.md`', 'instruction modules', 'skills', 'hooks', 'declared agents', 'client settings', 'scripts', 'documents', 'tests']) {
    assert.ok(rule.includes(component), `falta el componente ${component}`);
  }
});

test('the follow-up rule says the audit weighs each component, reports the six kinds of finding, and checks the level of the proposed version', () => {
  const [rule, ...extra] = find(/weighs/, /reports/);
  assert.ok(rule && extra.length === 0);
  assert.match(rule, /responsibility, dependencies, hierarchy, and interactions/);
  assert.match(rule, /checks that the version proposed to it takes the highest level among the changes since the last published version/);
  for (const kind of ['inconsistencies', 'contradictions', 'redundancies', 'ambiguities', 'overlaps', 'gaps']) {
    assert.ok(rule.includes(kind), `falta la clase ${kind}`);
  }
  assert.match(rule, /template-CI `\.readme\/` document keeps/);
});

test('a separate rule forbids publishing with a confirmed finding unresolved unless the user explicitly authorizes it', () => {
  const [rule, ...extra] = find(/maintained template/, /never publish/, /confirmed finding/, /unresolved/, /user explicitly authorizes/);
  assert.ok(rule && extra.length === 0);
});

test('a rule has the audit findings that fail a step in a derived project block the release, except a deliberate protection the template documents, and the authorization of the rule above does not lift the block', () => {
  const [rule, ...extra] = find(/maintained template/, /blocks the release/, /derived project/);
  assert.ok(rule && extra.length === 0);
  assert.match(rule, /requires a step the template-adoption `\.readme\/` document does not give blocks the release/);
  assert.match(rule, /whether it predates the release's changes or lies outside their scope, except a deliberate protection the template documents, and is fixed before publishing, which the authorization of the rule above does not lift;/);
  assert.doesNotMatch(rule, /no authorization lifts/);
  assert.match(rule, /apart from the other observations, which stay notes, and a confirmed note follows the rule above/);
  const all = rules(module12);
  assert.equal(all.indexOf(rule), all.findIndex((line) => /never publish a release with a confirmed finding/.test(line)) + 1);
});

test('a rule has the session, or an agent able to delegate, launch the review before the commit it makes or delegates, once per staged line while it stays unchanged', () => {
  const [rule, ...extra] = find(/^- Before committing, or delegating the commit of, changes an agent made/);
  assert.ok(rule && extra.length === 0);
  assert.match(rule, /have the session, or an agent able to delegate, launch an agent that wrote none of them to compare the staged lines read-only with the user's request, the specification, and the repository's rules/);
  assert.match(rule, /list every changed line that none of them requires; revert each of the change's own lines and rerun the checks, or ask the user about it before committing/);
  assert.match(rule, /and when the client offers no subagents, report the missing review as a validation gap/);
  assert.match(rule, /one review serves every commit made from the lines it covered while they stay unchanged, and lines changed after it, for example by reverting lines, are reviewed again\.$/);
  assert.doesNotMatch(rule, /exact|each staged set|once staged/);
});

test('a rule has an agent given the commit of agent-made changes that cannot launch the review stop, committing nothing, unless a review covered every line it would commit and none has changed since', () => {
  const [rule, ...extra] = find(/^- An agent given the commit/);
  assert.ok(rule && extra.length === 0);
  assert.equal(rule, '- An agent given the commit of changes an agent made that cannot launch the review stops and reports, committing nothing, unless a review covered every line it would commit and none of them has changed since, except where the client offers no subagents and the line above has it report the missing review as a validation gap.');
});

test('neither audit rule cites another module or names a tool, and the module stays within its limit', () => {
  for (const line of find(/audit/)) assert.doesNotMatch(line, /\d\d-[\w-]+\.md|\.mjs|`[^`]* [^`]*`|\bnode\b|\bgh\b|\bgit\b/);
  assert.ok(Buffer.byteLength(module12) <= 6 * 1024);
});

test('the publishing document describes the audit and says that no script checks it', () => {
  const doc = text('.readme', '94-template-ci.md');
  const section = doc.slice(doc.indexOf('## Publicar una versión'));
  assert.match(section, /agente en un contexto limpio/);
  assert.match(section, /no escribió ninguno de los cambios/);
  assert.match(section, /solo lectura/);
  assert.match(section, /hallazgo confirmado sin resolver/);
  assert.match(section, /autorización explícita del usuario/);
  assert.match(section, /ningún script ni hook/i);
  assert.match(section, /toda la plantilla y su configuración/);
  assert.match(section, /se resuelven en el cambio de la versión antes de publicar/);
});

test('the publishing document makes the findings that fail a derived project block the release, with the authorization of the previous rule not lifting it, and leaves the other confirmed findings to the general rule', () => {
  const [, paragraph] = publishing().split('\n\n');
  assert.match(paragraph, /También bloquea la release todo hallazgo que, en un proyecto derivado que adopta o usa la versión, hace fallar un paso o una comprobación, provoca un rechazo, pide confirmación sin motivo o exige un paso que \[Adopción de versiones de la plantilla\]\(96-template-adoption\.md\) no da/);
  assert.match(paragraph, /y se corrige antes de publicar, sin que lo levante la autorización de la regla anterior; no cuenta una protección deliberada que la plantilla documenta, como el sandbox/);
  assert.match(paragraph, /que son notas, y una nota confirmada sigue la regla anterior: no se publica con ella sin resolver, salvo autorización explícita del usuario\./);
  assert.doesNotMatch(paragraph, /ese documento describe/);
});

test('the publishing document quotes the audit brief verbatim as a block quote under its label', () => {
  const section = publishing();
  assert.match(section, /\*\*Encargo de la auditoría\*\*/);
  assert.match(section, /revisión integral de la plantilla/);
  for (const paragraph of brief) assert.ok(section.includes(`> ${paragraph}`), `falta el párrafo del encargo: ${paragraph.slice(0, 40)}`);
});

test('the release hook document says its rule is the one about the CI of the commit', () => {
  assert.match(text('.readme', '92-agent-hooks.md'), /hace cumplir la regla de no publicar un release con el CI de su commit sin pasar de `12-version-control\.md`/);
});
