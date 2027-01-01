// A pruned previous content makes apply take the working tree's contents, which must give every object the record holds:
// the one git stores of a file whose line endings it converts, and the one of a file stored with CRLF, which its
// conversion would not give back.

import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { ok } from './prompt-plan-written-types-fixture.mjs';

// Each conversion, set once stored.txt is committed with its CRLF, and the line ending it then gives a file stored with LF.
// Under text=auto that ending is core.eol's, whose default, native, is CRLF on Windows, so each of its cases sets it.
const textAuto = (eol) => (repo) => {
  repo.write('.gitattributes', '* text=auto\n');
  for (const args of [['config', 'core.eol', eol], ['add', '.gitattributes'], ['commit', '-q', '-m', 'attributes']]) ok(repo.git(...args));
};
const CONVERSIONS = {
  'text=auto and core.eol=lf': ['\n', textAuto('lf')],
  'text=auto and core.eol=crlf': ['\r\n', textAuto('crlf')],
  'core.autocrlf=true': ['\r\n', (repo) => ok(repo.git('config', 'core.autocrlf', 'true'))],
};
const bytes = (repo) => ['pruned.txt', 'stored.txt'].map((name) => readFileSync(join(repo.dir, name), 'latin1'));

for (const [conversion, [eol, set]] of Object.entries(CONVERSIONS)) {
  test(`prompt-plan pruned CRLF: under ${conversion} apply writes a sound patch of a file stored with CRLF and one whose previous content is pruned`, (t) => {
    const repo = startRepo(t, { 'pruned.txt': 'one\ntwo\n', 'stored.txt': 'one\r\ntwo\r\n' });
    set(repo);
    repo.write('pruned.txt', `one${eol}two${eol}`);
    const { patch } = patchPlan(repo, ['01']);
    const original = bytes(repo);
    const held = repo.git('rev-parse', 'HEAD:pruned.txt').stdout.trim();
    const stored = repo.git('cat-file', 'blob', 'HEAD:stored.txt').stdout;
    assert.equal(stored, 'one\r\ntwo\r\n', 'stored.txt is not stored with CRLF');
    ok(patch('record', '01', 'before'));
    repo.write('pruned.txt', `one${eol}changed${eol}`);
    repo.write('stored.txt', 'one\r\nchanged\r\n');
    const changed = bytes(repo);
    ok(patch('record', '01', 'after'));
    rmSync(join(repo.dir, '.git', 'objects', held.slice(0, 2), held.slice(2)));
    for (const [script, expected] of [['revert', original], ['apply', changed]]) {
      ok(patch(script, '01'));
      assert.deepEqual(bytes(repo), expected);
    }
  });
}

// A file stored with CRLF and an $Id$ keyword, which a checkout expands and git add collapses again: neither the file as
// it stands nor as git would add it anew is then the object the record holds.
const KEYWORDS = {
  'text=auto ident': ['*.txt text=auto ident\n', 'false'],
  'ident and core.autocrlf=true': ['*.txt ident\n', 'true'],
  'ident and core.autocrlf=input': ['*.txt ident\n', 'input'],
};
// A recorded fragment that edits a.txt, with the objects of its two sides and what a checkout writes for each.
function keyword(t, [attributes, autocrlf]) {
  const repo = startRepo(t, { 'a.txt': '$Id$\r\none\r\ntwo\r\n' });
  repo.write('.gitattributes', attributes);
  for (const args of [['config', 'core.autocrlf', autocrlf], ['add', '.gitattributes'], ['commit', '-q', '-m', 'attributes']]) ok(repo.git(...args));
  const { patch } = patchPlan(repo, ['01']);
  const id = () => repo.git('rev-parse', ':a.txt').stdout.trim();
  const before = id();
  ok(patch('record', '01', 'before'));
  repo.write('a.txt', '$Id$\r\none\r\nchanged\r\n');
  ok(repo.git('add', 'a.txt'));
  const after = id();
  ok(patch('record', '01', 'after'));
  const checkout = (blob) => repo.git('cat-file', '--filters', '--path=a.txt', blob).stdout;
  return { repo, patch, before: { id: before, text: checkout(before) }, after: { id: after, text: checkout(after) } };
}

for (const [conversion, settings] of Object.entries(KEYWORDS)) {
  test(`prompt-plan pruned CRLF: under ${conversion} apply and revert write a sound patch of a file with CRLF and $Id$ whose previous content is pruned`, (t) => {
    const made = keyword(t, settings);
    const written = () => readFileSync(join(made.repo.dir, 'a.txt'), 'latin1');
    ok(made.patch('revert', '01'));
    assert.equal(written(), made.before.text);
    const { id } = made.before;
    rmSync(join(made.repo.dir, '.git', 'objects', id.slice(0, 2), id.slice(2)));
    for (const [script, side] of [['apply', made.after], ['revert', made.before]]) {
      ok(made.patch(script, '01'));
      assert.equal(written(), side.text);
    }
  });
}
