import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { makeRepo, run, hookFor, runClientHook } from './support.mjs';

const header = '| ID | Solicitado | Componente | Cambio | Estado | Entregado | Evidencia |\n| --- | --- | --- | --- | --- | --- | --- |\n';
const row = (id, state, extra = 'x') => `| ${id} | 2026-01-01 | ${extra} | ${extra} | ${state} | 2026-01-02 | ${extra} |\n`;
const todo = '| TODO | TODO | TODO | TODO | TODO | TODO | TODO |\n';
// The first row sits on line 5: the title is line 1, the header line 3 and the delimiter line 4.
const doc = (rows = '') => `# Cambios\n\n${header}${rows}`;
const lines = (output) => output.trim().split('\n');
function check(repo, contents) {
  repo.write('.docs/changes.md', contents);
  const result = repo.script('check-changes.mjs');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  return result.stdout;
}

test('a missing register is silent and exits with 0', (t) => {
  const result = makeRepo(t).script('check-changes.mjs');
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
});

test('the skeleton with only the TODO row is silent', (t) => {
  const repo = makeRepo(t);
  assert.equal(check(repo, doc(todo)), '');
  assert.equal(check(repo, doc()), '');
});

test('valid delivered and discarded rows, including a final letter and a kept domain ID, are silent', (t) => {
  const repo = makeRepo(t);
  assert.equal(check(repo, doc(row('FEAT-0001', 'entregado') + row('FEAT-0002A', 'entregado')
    + row('DEC-0003', 'descartado') + row('FEAT-0002B', 'descartado'))), '');
  assert.equal(check(repo, doc(row('REQ-12', 'entregado') + row('FEAT-001', 'entregado')
    + row('FEAT-00001', 'descartado'))), '', 'the digit count of the sequence is not enforced');
});

test('a state other than entregado or descartado is invalid, on the line of its row', (t) => {
  const repo = makeRepo(t);
  for (const state of ['pendiente', 'en_curso', 'resuelto', 'delivered', '']) {
    const output = check(repo, doc(row('FEAT-0001', 'entregado') + row('FEAT-0002', state)));
    assert.deepEqual(lines(output).map((line) => line.replace(/\(.*$/, '')), ['.docs/changes.md:6: state is invalid ']);
  }
});

test('malformed IDs are reported: lowercase, no prefix, no hyphen, lowercase final letter, two final letters', (t) => {
  const repo = makeRepo(t);
  for (const id of ['feat-0001', '0001', '-0001', 'FEAT0001', 'FEAT-0001a', 'FEAT-0001AB']) {
    const output = check(repo, doc(row(id, 'entregado')));
    assert.match(output, /^\.docs\/changes\.md:5: ID is malformed \(/, id);
    assert.equal(lines(output).length, 1, id);
  }
});

test('a repeated ID is reported on the later row, within a table and across tables', (t) => {
  const repo = makeRepo(t);
  const same = row('FEAT-0001', 'entregado');
  assert.match(check(repo, doc(same + same)), /^\.docs\/changes\.md:6: duplicate ID \(/);
  const output = check(repo, doc(same) + `\n## Otros\n\n${header}${same}`);
  assert.match(output, /^\.docs\/changes\.md:11: duplicate ID \(/);
  assert.equal(lines(output).length, 1);
});

test('the TODO row beside a real row is reported on the TODO line, before or after it', (t) => {
  const repo = makeRepo(t);
  assert.match(check(repo, doc(todo + row('FEAT-0001', 'entregado'))), /^\.docs\/changes\.md:5: TODO coexists with a change \(/);
  assert.match(check(repo, doc(row('FEAT-0001', 'descartado') + todo)), /^\.docs\/changes\.md:6: TODO coexists with a change \(/);
  assert.equal(check(repo, doc(todo + row('', ''))), '', 'a row with an empty ID is ignored');
});

test('the output never copies the contents of a row', (t) => {
  const repo = makeRepo(t);
  const note = 'private evidence';
  const output = check(repo, doc(todo + row('FEAT-0001', 'pendiente', note) + row('FEAT-0001', 'entregado', note)
    + row('feat-9', 'descartado', note)));
  assert.equal(lines(output).length, 4);
  assert.doesNotMatch(output, /private evidence|FEAT-0001|feat-9|pendiente|2026-01/);
});

test('each finding cites its exact rule and the schema, sorted by line', (t) => {
  const repo = makeRepo(t);
  const output = check(repo, doc(todo + row('FEAT-0001', 'pendiente') + row('feat-2', 'entregado')
    + row('FEAT-0001', 'entregado')));
  assert.deepEqual(lines(output), [
    '.docs/changes.md:5: TODO coexists with a change (10-documents.md; .docs/changes.md schema)',
    '.docs/changes.md:6: state is invalid (10-documents.md; .docs/changes.md schema)',
    '.docs/changes.md:7: ID is malformed (11-pending-work.md; .docs/changes.md schema)',
    '.docs/changes.md:8: duplicate ID (11-pending-work.md; .docs/changes.md schema)',
  ]);
});

test('tables under any heading count, backticks are stripped, other tables and fenced examples are ignored', (t) => {
  const repo = makeRepo(t);
  const other = '\n| A | B |\n| --- | --- |\n| x | y |\n';
  const fenced = '\n```text\n' + row('feat-1', 'x') + '```\n';
  assert.equal(check(repo, `# Cambios\n\n## Notas\n\n${header}${row('`FEAT-0001`', '`entregado`')}${other}${fenced}`), '');
  assert.match(check(repo, `# Cambios\n\n## Notas\n\n${header}${row('FEAT-0001', '`x`')}`), /state is invalid/);
});

test('runs from a subdirectory, and from outside any repository or inside an independent nested one finds no register', (t) => {
  const repo = makeRepo(t);
  repo.write('.docs/changes.md', doc(row('FEAT-0001', 'pendiente')));
  mkdirSync(join(repo.dir, 'sub'));
  const script = join(repo.dir, '.scripts/check-changes.mjs');
  assert.equal(run(process.execPath, [script], { cwd: join(repo.dir, '..') }).stdout, '');
  assert.match(run(process.execPath, [script], { cwd: join(repo.dir, 'sub') }).stdout, /state is invalid/);
  const nested = join(repo.dir, 'sub');
  assert.equal(run('git', ['init', '-q', nested]).status, 0);
  assert.equal(run(process.execPath, [script], { cwd: nested }).stdout, '');
});

test('a directory in place of the register is no register', (t) => {
  const repo = makeRepo(t);
  mkdirSync(join(repo.dir, '.docs/changes.md'), { recursive: true });
  const result = repo.script('check-changes.mjs');
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
});

test('a symlinked register or .docs directory that leaves the repository is no register', (t) => {
  const other = makeRepo(t);
  other.write('external.md', doc(row('FEAT-0001', 'pendiente')));
  other.write('.docs/changes.md', doc(row('FEAT-0001', 'pendiente')));
  const linkRepo = makeRepo(t);
  mkdirSync(join(linkRepo.dir, '.docs'));
  try { symlinkSync(join(other.dir, 'external.md'), join(linkRepo.dir, '.docs/changes.md')); }
  catch (error) { if (error.code === 'EPERM') return; throw error; }
  assert.equal(linkRepo.script('check-changes.mjs').stdout, '');
  const dirLinkRepo = makeRepo(t);
  try { symlinkSync(join(other.dir, '.docs'), join(dirLinkRepo.dir, '.docs'), 'dir'); }
  catch (error) { if (error.code === 'EPERM') return; throw error; }
  assert.equal(dirLinkRepo.script('check-changes.mjs').stdout, '');
});

test('both client prompt hooks execute the shared checker', (t) => {
  const repo = makeRepo(t);
  repo.write('.docs/changes.md', doc(row('FEAT-0001', 'pendiente')));
  for (const client of ['claude', 'codex']) {
    const result = runClientHook(client, hookFor(client, 'UserPromptSubmit', 'check-changes.mjs'), repo);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /state is invalid/);
  }
});
