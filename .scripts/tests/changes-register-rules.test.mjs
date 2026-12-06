// Text tests of the change register: the register file, its primary-reference entry, and the instruction modules
// that govern it. They read repository files only, so they start no git and no process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const rows = (path) => read(path).split('\n');
const has = (path, line) => assert.ok(rows(path).includes(line), `${path} lacks the line: ${line}`);
// The given consecutive lines, the first of them right after a line that starts with prefix.
function after(path, prefix, expected) {
  const all = rows(path), wanted = [].concat(expected), at = all.indexOf(wanted[0]);
  assert.ok(at > 0, `${path} lacks the line: ${wanted[0]}`);
  assert.ok(all[at - 1].startsWith(prefix), `${path}: the line is not right after "${prefix}", but after "${all[at - 1]}"`);
  assert.deepEqual(all.slice(at, at + wanted.length), wanted);
}
const startsWith = (path, prefix) => rows(path).filter((line) => line.startsWith(prefix));
const MODULES = '.agents/instructions/';

test('.docs/changes.md holds exactly the Spanish skeleton with its TODO row', () => {
  assert.equal(read('.docs/changes.md'), [
    '# Cambios',
    '',
    'Los cambios solicitados que ya se cerraron: entregados o descartados. Lo que aún no se entrega vive en su entrada de [backlog.md](backlog.md), los defectos de lo ya entregado en [bugs.md](bugs.md) y las vulnerabilidades en [security.md](security.md). Al registrar el primer cambio, elimina la fila `TODO`. Una tabla sin filas conserva su encabezado y delimitador.',
    '',
    '- Una fila por cada cambio normal o de riesgo que el usuario solicitó y por cada entrada que sale de [backlog.md](backlog.md), escrita al cerrarlo; nunca por un cambio trivial que no estuvo pendiente, por la entrega de solo una parte sin identificador propio de una entrada ni por un cambio cuya entrega ya registra completa una entrada `BUG-…` o `VULN-…`.',
    '- Identificador estable con el prefijo de tipo y la secuencia de [backlog.md](backlog.md), como `FEAT-0001`, nunca reutilizado; el cambio que estuvo pendiente conserva el de su entrada.',
    '- Fechas `YYYY-MM-DD`. Sin secretos, datos personales ni detalles explotables: enlaza un registro privado si hace falta.',
    '- «Cambio» dice en una frase qué se pidió. La evidencia contiene solo una frase de lo entregado y la ruta del test o la comprobación que lo prueba; la de un cambio descartado, una frase con el motivo.',
    '- El commit que entrega un cambio cita su identificador en el mensaje, así que la fila no guarda commits.',
    '- El detalle de la solicitud, las medidas y el diagnóstico van en el commit, el test o un registro privado enlazado, nunca en la fila.',
    '',
    'Estados: `entregado` (sus criterios de aceptación se verificaron) y `descartado` (se retiró de lo pendiente sin entregarlo). Entregado: la fecha de la entrega, o `sin entrega` si se descartó.',
    '',
    '| ID | Solicitado | Componente | Cambio | Estado | Entregado | Evidencia |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    '| TODO | TODO | TODO | TODO | TODO | TODO | TODO |',
    '',
  ].join('\n'));
});

test('AGENTS.md lists the Changes primary reference right after Bugs and keeps the others', () => {
  after('AGENTS.md', '- [Bugs](.docs/bugs.md)', ['- [Changes](.docs/changes.md)', '- [Security](.docs/security.md)']);
  for (const name of ['Product', 'Design', 'Stack', 'Plan', 'Coverage', 'Bugs', 'Security', 'Backlog']) {
    assert.equal(startsWith('AGENTS.md', `- [${name}](.docs/`).length, 1, name);
  }
});

const ROUTING = '- `11-pending-work.md`: before answering about, recording, updating, moving, or closing pending work in `.docs/backlog.md`.';
const SCOPE = 'Read before answering about, recording, updating, moving, or closing pending work in `.docs/backlog.md`.';
const afterBefore = (line) => line.slice(line.indexOf('before ') + 'before '.length);

test('AGENTS.md keeps the 11-pending-work.md routing entry as it was and matching the module scope line', () => {
  const [entry, ...others] = startsWith('AGENTS.md', '- `11-pending-work.md`:');
  assert.equal(others.length, 0);
  assert.equal(entry, ROUTING);
  const [scope] = startsWith(`${MODULES}11-pending-work.md`, 'Read before');
  assert.equal(afterBefore(entry), afterBefore(scope), 'the entry and the module scope line say the same after "before"');
});

test('11-pending-work.md keeps its scope line as it was and matching the AGENTS.md routing entry', () => {
  const [scope, ...others] = startsWith(`${MODULES}11-pending-work.md`, 'Read before');
  assert.equal(others.length, 0);
  assert.equal(scope, SCOPE);
  const [entry] = startsWith('AGENTS.md', '- `11-pending-work.md`:');
  assert.equal(afterBefore(scope), afterBefore(entry), 'the module scope line and the AGENTS.md entry say the same after "before"');
});

test('01-meta-guidelines.md replaces the template-maintenance rule with the one that covers the template changes record', () => {
  has(`${MODULES}01-meta-guidelines.md`, '- Keep template-maintenance findings, the template\'s own pending work, and the record of the template\'s own changes, out of the primary-reference skeletons that derived projects inherit; report them, or record them in a template-owned register when one is configured.');
  assert.deepEqual(startsWith(`${MODULES}01-meta-guidelines.md`, '- Keep template-maintenance findings out of'), []);
});

test('02-change-workflow.md ends with the two rules that record a verified change in .docs/changes.md', () => {
  const all = rows(`${MODULES}02-change-workflow.md`).filter((line) => line !== '');
  assert.deepEqual(all.slice(-2), [
    '- Before closing a requested change whose criteria are verified, record it in `.docs/changes.md`, unless it delivers only an unidentified part of a `.docs/backlog.md` item, which gets its row when the item is complete, or a bug or vulnerability entry records its whole delivery.',
    '- Give that row the identifier of the `.docs/backlog.md` item or identified part the change completes, and otherwise a new one: an uppercase type prefix and the four-digit number above the highest used in `.docs/changes.md`, in `.docs/backlog.md` and its history, and in the domain registers.',
  ]);
  assert.ok(all.at(-4).startsWith('- When implementation or verification shows that a criterion'), 'the rule before the open-change rule stays');
  assert.equal(startsWith(`${MODULES}02-change-workflow.md`, '- Read active entries').length, 1, 'the existing rules stay');
  for (const old of ['under the identifier of the `.docs/backlog.md` entry it delivers', 'under the next identifier of the `.docs/backlog.md` scheme']) {
    assert.ok(!all.some((line) => line.includes(old)), `the text of a previous rule version is gone: ${old}`);
  }
});

test('10-documents.md names .docs/changes.md as the owner of delivered and discarded changes', () => {
  const [rule, ...others] = startsWith(`${MODULES}10-documents.md`, '- Update only the owner of each changed fact');
  assert.equal(others.length, 0);
  assert.ok(rule.includes('defects in `.docs/bugs.md`, delivered and discarded changes in `.docs/changes.md`, security and maintenance evidence in `.docs/security.md`'));
  assert.ok(!rule.includes('defects in `.docs/bugs.md`, security and maintenance evidence'));
  assert.ok(rule.startsWith('- Update only the owner of each changed fact: product intent in `.docs/product.md`'));
  assert.ok(rule.endsWith('public usage in `README.md`, and detailed operation in `.readme/`.'));
});

test('10-documents.md has the four change row rules right after the compaction rule', () => {
  after(`${MODULES}10-documents.md`, '- Compact historical closed evidence', [
    '- Give each change row its identifier, request date, component, one sentence of what was asked, state, and delivery date, and keep its evidence to one sentence of what was delivered and the path of the test or check that proves it, or one sentence of the reason when discarded.',
    '- Keep commits out of a change row, since the commit that delivers the change names its identifier.',
    '- Remove the `TODO` row when recording the first change.',
    '- Preserve the header and delimiter of a change table with no rows.',
    '- Keep `.docs/security.md` to its schema: the application\'s version, component security status, vulnerabilities and advisories with remediation, accepted exceptions, evidence, and history, citing `.docs/stack.md` for versions.',
  ]);
});

test('10-documents.md keeps the bug row rules unchanged', () => {
  after(`${MODULES}10-documents.md`, '- Keep `.docs/coverage.md` to', [
    '- Record or update a confirmed defect in delivered behavior found during an authorized change in `.docs/bugs.md`; for a diagnosis-only request, report the update instead.',
    '- Place each bug row in the section matching its state, moving the complete row when it closes and preserving its stable ID and regression test path.',
    '- Remove the Activos `TODO` row when recording the first bug, even if it belongs in Cerrados.',
    '- Preserve the header and delimiter of a bug table with no rows.',
    '- Link each bug and its regression test both ways.',
    '- Keep each bug\'s security impact in its row and the vulnerability\'s state in the linked `.docs/security.md` entry.',
    '- Keep bug evidence to one sentence for cause, one for the fix, the regression test path, and the fix commit or version, without inventing pending or nonexistent evidence.',
    '- Put measures, reproduction, and extended diagnosis in the commit, test, or a linked private record, never in the bug row.',
    '- Compact historical closed evidence optionally when its row is edited again; moving a row during migration does not require compaction.',
  ]);
});

test('10-documents.md puts .docs/changes.md between the bugs and security records in the update order', () => {
  const [rule, ...others] = startsWith(`${MODULES}10-documents.md`, '- Update upstream intent first');
  assert.equal(others.length, 0);
  assert.ok(rule.includes('(`.docs/coverage.md`, `.docs/bugs.md`, `.docs/changes.md`, `.docs/security.md`,'));
  assert.ok(!rule.includes('(`.docs/coverage.md`, `.docs/bugs.md`, `.docs/security.md`,'));
  assert.ok(rule.endsWith('`.readme/`, `README.md`), recording a pending entry before referencing it.'));
});

test('11-pending-work.md counts .docs/changes.md among the places the next identifier must exceed', () => {
  const [rule, ...others] = startsWith(`${MODULES}11-pending-work.md`, '- Identify each item with an uppercase type prefix');
  assert.equal(others.length, 0);
  assert.ok(rule.includes('take the next number above the highest used in the register\'s history, in `.docs/changes.md`, and in the domain registers, and never reuse one.'));
  assert.ok(rule.startsWith('- Identify each item with an uppercase type prefix and a four-digit sequence, such as `FEAT-0001`, keeping an existing domain identifier; '));
  assert.ok(startsWith(`${MODULES}11-pending-work.md`, '- When an item is split into parts delivered separately').length === 1, 'the split rule stays');
});

test('11-pending-work.md records the delivered change row before removing completed work', () => {
  const path = `${MODULES}11-pending-work.md`;
  assert.equal(startsWith(path, '- Before removing completed work').length, 1);
  after(path, '- Reuse an existing item when another document describes the same work', [
    '- Before removing completed work, verify its completion criteria and record the delivered facts in their owning documents and its row in `.docs/changes.md` under the same identifier, then remove the entry and its index row and repoint or remove incoming references; after a partial delivery, remove only the delivered detail.',
    '- Before removing an item that will not be delivered, record its row in `.docs/changes.md` as discarded, under the same identifier and with the reason.',
    '- When no entries remain, leave `.docs/backlog.md` empty and keep the file; reference private evidence instead of copying it.',
  ]);
});
