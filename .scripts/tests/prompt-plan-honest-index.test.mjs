// A file taken out of the index that stays on disk and that version control ignores stops record after, which writes
// nothing, also where its name is no UTF-8: otherwise the patch records a deletion that did not happen.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { linux, noStack, ok, raw, tree } from './prompt-plan-written-types-fixture.mjs';

const OUT_OF_INDEX = /the index no longer tracks these files of its before snapshot, which stay on disk[^\n]*:\n {2}(?:\$')?s[^\n]*c\.log/;

for (const [kind, name, skip] of [['UTF-8', 's\xc3\xa9c.log', false], ['no UTF-8', 's\xe9c.log', linux]]) {
  test(`prompt-plan honest index: record after refuses an ignored file that left the index and stays on disk, name ${kind}`, { skip }, (t) => {
    const repo = startRepo(t);
    writeFileSync(raw(repo, name), 'log\n');
    for (const args of [['add', '-A'], ['commit', '-q', '-m', 'log']]) ok(repo.git(...args));
    const { plan, patch } = patchPlan(repo, ['01']);
    ok(patch('record', '01', 'before'));
    // A pattern, since git takes no name that is no UTF-8 as an argument.
    ok(repo.git('rm', '--cached', '-q', '--', '*.log'));
    repo.write('.gitignore', '.temp/\n*.log\n');
    repo.write('kept.txt', 'changed\n');
    const held = tree(repo.dir);
    const result = patch('record', '01', 'after');
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, OUT_OF_INDEX);
    noStack(result);
    assert.deepEqual(['01.before', '01.patch', '01.state'].map((file) => existsSync(join(plan, 'patch', file))), [true, false, false]);
    assert.deepEqual(tree(repo.dir), held);
    // Tracked again, the fragment records, and the file it left as it was is no part of its change.
    ok(repo.git('add', '-f', '--', '*.log'));
    ok(patch('record', '01', 'after'));
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(plan, 'patch', '01.state'), 'utf8')).files).sort(), ['.gitignore', 'kept.txt']);
  });
}
