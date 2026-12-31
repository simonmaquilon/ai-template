// l is a folder under one name and a file under another, and the fragment turns the folder into a link to out/, which
// version control ignores. A revert that cannot delete the link writes nothing, so it never writes through the link into
// out/: not either where the two names are no UTF-8 and read alike. UTF-8 names, which the same assertions hold for, run
// too.

import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, mkdirSync, readFileSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { linux, ok, partial, raw, remove, tree, unwritable } from './prompt-plan-written-types-fixture.mjs';

// The bytes of è and é, one character per byte, as raw() takes a name: in UTF-8, and as they are in Latin-1.
const NAMES = [['UTF-8', '\xc3\xa8', '\xc3\xa9'], ['no UTF-8', '\xe8', '\xe9']];
const write = (repo, name, text) => {
  mkdirSync(raw(repo, dirname(name)), { recursive: true });
  writeFileSync(raw(repo, name), text);
};

for (const [kind, one, two] of NAMES) {
  test(`prompt-plan alike names: revert writes through no link its folder keeps, ${kind} names`, { skip: linux || unwritable }, (t) => {
    const repo = startRepo(t);
    appendFileSync(join(repo.dir, '.git', 'info', 'exclude'), 'out/\n');
    const [linked, plain] = [`caf${one}`, `caf${two}`];
    write(repo, 'out/x', 'precious\n');
    write(repo, `${linked}/l/x`, 'x\n');
    write(repo, `${plain}/l`, 'file\n');
    for (const args of [['add', '-A'], ['commit', '-q', '-m', 'base']]) ok(repo.git(...args));
    const { patch } = patchPlan(repo, ['01']);
    ok(patch('record', '01', 'before'));
    remove(repo, `${linked}/l/x`);
    rmdirSync(raw(repo, `${linked}/l`));
    symlinkSync('../out', raw(repo, `${linked}/l`));
    write(repo, `${plain}/l`, 'changed\n');
    ok(repo.git('add', '-A'));
    ok(patch('record', '01', 'after'));
    const was = tree(repo.dir);
    chmodSync(raw(repo, linked), 0o555);
    const result = patch('revert', '01');
    chmodSync(raw(repo, linked), 0o755);
    assert.equal(readFileSync(join(repo.dir, 'out', 'x'), 'utf8'), 'precious\n');
    partial(result);
    assert.deepEqual(tree(repo.dir), was);
  });
}
