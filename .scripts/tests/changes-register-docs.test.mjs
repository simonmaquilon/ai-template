// Text tests of the change register wiring and its mentions in the skill, the README, the hooks table and the
// readme documents. They read repository files only, so they start no git and no process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const rows = (path) => read(path).split('\n');
// The given consecutive lines, the first of them right after a line that starts with prefix.
function after(path, prefix, expected) {
  const all = rows(path), wanted = [].concat(expected), at = all.indexOf(wanted[0]);
  assert.ok(at > 0, `${path} lacks the line: ${wanted[0]}`);
  assert.ok(all[at - 1].startsWith(prefix), `${path}: the line is not right after "${prefix}", but after "${all[at - 1]}"`);
  assert.deepEqual(all.slice(at, at + wanted.length), wanted);
}
const oneLineStartingWith = (path, prefix) => {
  const found = rows(path).filter((line) => line.startsWith(prefix));
  assert.equal(found.length, 1, `${path}: expected one line starting with ${prefix}`);
  return found[0];
};
const SKILL = '.agents/skills/commit/SKILL.md';
const HOOKS = '.readme/92-agent-hooks.md';
const CLAUSE = 'when a group delivers, or delivers part of, a change that .docs/changes.md records or an item of .docs/backlog.md, end the why paragraph with a sentence in the literal format Delivers, one space, that identifier, and a period (for example, Delivers FEAT-0007.), and never fabricate or infer an identifier that neither register holds; ';

test('commit skill: the Delivers clause sits right before the multiple-messages separator clause', () => {
  const text = read(SKILL);
  assert.equal(text.split(CLAUSE).length, 2, 'the clause appears once');
  assert.ok(text.includes(`${CLAUSE}separate multiple commit messages with exactly two blank lines;`));
  assert.ok(text.includes(`before the first commit message; ${CLAUSE}`));
  assert.ok(!text.includes('when a group delivers a change that'), 'the previous clause start is gone');
  assert.ok(text.includes('include the bullet list only when the change has non-obvious context'), 'the following rules stay');
});

test('12-version-control.md asks the commit message to name the change identifier, right after the convention rule', () => {
  after('.agents/instructions/12-version-control.md', '- Follow the repository\'s message convention', [
    '- Name in the message of each commit that delivers a change, or part of one, the identifier that `.docs/changes.md` or its `.docs/backlog.md` entry gives it.',
    '- Commit on the branch the user named, or the checked-out branch when none is named, without switching or creating one.',
  ]);
});

test('start skill documents: setup does not fill the changes register either', () => {
  const path = '.agents/skills/start/references/documents.md';
  assert.ok(rows(path).includes('- Setup does not fill the coverage.md, bugs.md, or changes.md registers.'));
  assert.ok(!rows(path).includes('- Setup does not fill the coverage.md or bugs.md registers.'));
});

test('README.md links the Cambios document right after Bugs', () => {
  after('README.md', '- [Bugs](.docs/bugs.md): bugs activos y cerrados.', [
    '- [Cambios](.docs/changes.md): cambios solicitados, entregados y descartados.',
    '- [Seguridad](.docs/security.md): estado de seguridad, vulnerabilidades y riesgos aceptados.',
  ]);
});

test('run-checks.mjs runs the change register check right after the bug register one', () => {
  const line = "  ['change register', [join('.scripts', 'check-changes.mjs')], (run) => run.status === 0 && run.stdout.trim() === ''],";
  after('.scripts/run-checks.mjs', "  ['bug register'", line);
  const all = rows('.scripts/run-checks.mjs');
  assert.ok(all[all.indexOf(line) + 1].startsWith("  ['markdown structure'"), 'the next step stays');
});

for (const [client, path] of [['claude', '.claude/settings.json'], ['codex', '.codex/hooks.json']]) {
  test(`${path}: the ${client} UserPromptSubmit hook for check-changes.mjs follows the check-bugs one and mirrors it`, () => {
    const groups = JSON.parse(read(path)).hooks.UserPromptSubmit;
    const group = groups.find((candidate) => candidate.hooks.some((hook) => JSON.stringify(hook).includes('check-bugs.mjs')));
    const at = group.hooks.findIndex((hook) => JSON.stringify(hook).includes('check-bugs.mjs'));
    const expected = JSON.parse(JSON.stringify(group.hooks[at]).replaceAll('check-bugs.mjs', 'check-changes.mjs')
      .replace('Checking bug register', 'Checking change register'));
    assert.deepEqual(group.hooks[at + 1], expected);
    assert.equal(group.hooks[at + 1].statusMessage, 'Checking change register');
    assert.ok(JSON.stringify(group.hooks[at + 1]).includes('check-changes.mjs'));
  });
}

test('92-agent-hooks.md lists the change register hook in the table, right after the bug register one', () => {
  after(HOOKS, '| Avisa de estados no válidos para su sección', '| Avisa de estados no válidos, de IDs de cambios repetidos o mal formados y de la fila `TODO` junto a cambios reales | `UserPromptSubmit` | `10-documents.md`, `11-pending-work.md` y `.docs/changes.md` | `.scripts/check-changes.mjs` |');
});

test('92-agent-hooks.md describes the change hook in the UserPromptSubmit paragraph, right after the bug hook sentence', () => {
  const paragraph = oneLineStartingWith(HOOKS, 'Los de `UserPromptSubmit` imprimen texto plano');
  assert.ok(paragraph.includes('o que no sea un archivo regular. El de cambios comprueba, según `10-documents.md`, `11-pending-work.md` y `.docs/changes.md`, que cada estado sea `entregado` o `descartado`, que cada ID tenga un prefijo en mayúsculas, un guion y una secuencia de dígitos, con una letra final opcional, que ninguno se repita y que la fila `TODO` no conviva con cambios reales; imprime los avisos en stdout y termina con código 0, y trata como sin registro los mismos archivos. El de enlaces también avisa'));
  assert.ok(!paragraph.includes('un prefijo de tipo en mayúsculas y una secuencia de cuatro dígitos'), 'the previous ID description is gone');
});

test('94-template-ci.md lists the change register check right after the bug register one', () => {
  after('.readme/94-template-ci.md', '- la comprobación de bugs de `.scripts/check-bugs.mjs`', [
    '- la comprobación de cambios de `.scripts/check-changes.mjs`, que falla si informa de estados no válidos, IDs repetidos o mal formados o una fila `TODO` junto a cambios reales;',
    '- la comprobación de enlaces de `.scripts/check-doc-links.mjs`, que aquí falla si informa de algo;',
  ]);
});

test('96-template-adoption.md lists changes.md in the skeletons and its check among the post-adoption commands', () => {
  const path = '.readme/96-template-adoption.md';
  const skeletons = oneLineStartingWith(path, '- los esqueletos de `.docs/`');
  assert.ok(skeletons.includes('`coverage.md`, `bugs.md`, `changes.md` y `security.md`'));
  assert.ok(!skeletons.includes('`coverage.md`, `bugs.md` y `security.md`'));
  after(path, '  node .scripts/check-bugs.mjs', '  node .scripts/check-changes.mjs');
});
