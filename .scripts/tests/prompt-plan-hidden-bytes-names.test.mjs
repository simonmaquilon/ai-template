// Where a name is no UTF-8, or reads as another one does, restore, revert, and apply refuse what they refuse under a UTF-8
// name and write nothing. Each case runs with a UTF-8 name too, which the same assertions hold for.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { linux, noStack, ok, raw, tree } from './prompt-plan-written-types-fixture.mjs';

// The bytes of è and é, one character per byte, as raw() takes a name: in UTF-8, and as they are in Latin-1.
const NAMES = [['UTF-8', '\xc3\xa8', '\xc3\xa9'], ['no UTF-8', '\xe8', '\xe9']];
const WAYS = { restore: 'a restore', revert: 'reverting it', apply: 'applying it' };
const REDACT = { clean: "sed 's/^key=.*/key=REDACTED/'" };
// A long-running filter of git's process protocol, version 2, which redacts the key on the way in.
const PROCESS = `import { readSync, writeSync } from 'node:fs';
const read = (n) => { const b = Buffer.alloc(n); for (let i = 0, got; i < n; i += got) if (!(got = readSync(0, b, i, n - i, null))) process.exit(0); return b.toString(); };
const list = () => { const lines = []; for (let n; (n = parseInt(read(4), 16));) lines.push(read(n - 4)); return lines; };
const send = (...all) => all.forEach((s) => writeSync(1, s === null ? '0000' : (s.length + 4).toString(16).padStart(4, '0') + s));
list(); send('git-filter-server\\n', 'version=2\\n', null); list(); send('capability=clean\\n', 'capability=smudge\\n', null);
for (;;) {
  const clean = list().includes('command=clean\\n'), text = list().join('');
  send('status=success\\n', null, clean ? text.replace(/^key=.*/m, 'key=REDACTED') : text, null, null);
}
`;

const write = (repo, name, text) => {
  mkdirSync(raw(repo, dirname(name)), { recursive: true });
  writeFileSync(raw(repo, name), text, 'latin1');
};
const read = (repo, name) => readFileSync(raw(repo, name), 'utf8');
const commit = (repo) => [['add', '-A'], ['commit', '-q', '-m', 'base']].forEach((args) => ok(repo.git(...args)));
const config = (repo, filter) => Object.entries(filter).forEach(([key, value]) => ok(repo.git('config', `filter.redact.${key}`, value)));

// Fragment 01, which changes kept.txt and the filtered file, brought to where way is to run, with head as that file's
// first line on disk: before the after record for restore, after it for revert, and after the revert for apply.
function staged(t, way, { file, at = '.gitattributes', rule = '*.env', attrs = 'filter=redact', filter = REDACT, end = '\n', stored = 'key=REDACTED', head = 'key=secret-123' }, more = () => {}) {
  const repo = startRepo(t);
  const put = (first, name) => write(repo, file, `${first}${end}name=${name}${end}`);
  put(stored, 'a');
  write(repo, at, `${rule} ${attrs}\n`);
  if (filter.process) repo.write('.temp/redact.mjs', PROCESS);
  config(repo, filter);
  commit(repo);
  const { patch } = patchPlan(repo, ['01']);
  put(way === 'apply' ? stored : head, 'a');
  ok(patch('record', '01', 'before'));
  put(way === 'apply' ? stored : head, 'b');
  repo.write('kept.txt', 'changed\n');
  more(repo);
  if (way !== 'restore') ok(patch('record', '01', 'after'));
  if (way === 'apply') {
    ok(patch('revert', '01'));
    put(head, 'a');
  }
  return { repo, patch, run: () => (way === 'restore' ? patch('record', '01', 'restore') : patch(way, '01')) };
}
// The refusal of a filter that hides bytes, naming one file, with every file as it was.
function refused(way, { repo, run }) {
  const was = tree(repo.dir);
  const result = run();
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  assert.deepEqual(tree(repo.dir), was, result.stderr);
  assert.match(result.stderr, new RegExp(`a filter git runs on these files hides bytes they hold now, which ${WAYS[way]} would overwrite[^\\n]*\\n  [^\\n]*\\.env\\n?$`));
  noStack(result);
}
// Success, with kept.txt and the filtered file's name line as the state way leads to holds them.
function done(way, file, { repo, run }) {
  ok(run());
  assert.match(read(repo, file), new RegExp(`name=${way === 'apply' ? 'b' : 'a'}\\b`));
  assert.equal(read(repo, 'kept.txt'), way === 'apply' ? 'changed\n' : 'before\n');
}

// Ways a filter hides bytes, as the file's name and what gives it the filter, then what breaks its checkout.
const HIDDEN = [
  ['a clean filter', (c) => ({ file: `caf${c}.env` })],
  ['a clean filter, for a file in a folder', (c) => ({ file: `caf${c}/app.env` })],
  ['attributes inside the folder', (c) => ({ file: `caf${c}/app.env`, at: `caf${c}/.gitattributes`, rule: 'app.env' })],
  ['a rule naming the file', (c) => ({ file: `caf${c}.env`, at: '.git/info/attributes', rule: `caf${c}.env` })],
  ['a process filter', (c) => ({ file: `caf${c}.env`, filter: { process: `"${process.execPath}" .temp/redact.mjs` } })],
  ['a smudge filter that fails', (c) => ({ file: `caf${c}.env` }), { smudge: 'false', required: 'true' }],
];
// Filtered files of which a checkout loses nothing.
const SHOWN = [
  ['a lossy filter with nothing to hide', { head: 'key=REDACTED' }],
  ['a filter that keeps every byte, with CRLF and a stale $Id$', { attrs: 'filter=redact text eol=crlf ident', filter: { clean: 'cat' }, end: '\r\n', stored: '$Id$', head: `$Id: ${'0'.repeat(40)} $` }],
  ['a filter the checkout undoes', { filter: { clean: "sed 's/SITE/site/'", smudge: "sed 's/site/SITE/'" }, stored: 'SITE', head: 'SITE' }],
];
for (const [kind, one, two] of NAMES) {
  for (const way of Object.keys(WAYS)) {
    const [file, other] = [`caf${one}.env`, `caf${two}.env`];
    const named = (title, body) => test(`prompt-plan hidden bytes: ${way} ${title}, ${kind} name`, { skip: linux }, body);
    for (const [label, spec, breaks] of HIDDEN) {
      named(`refuses them under ${label}`, (t) => {
        const ready = staged(t, way, spec(one));
        config(ready.repo, breaks ?? {});
        refused(way, ready);
      });
    }
    for (const [label, spec] of SHOWN) named(`goes on under ${label}`, (t) => done(way, file, staged(t, way, { file, ...spec })));
    if (way !== 'restore') {
      named('all refuses them', (t) => {
        const ready = staged(t, way, { file });
        refused(way, { ...ready, run: () => ready.patch(way, 'all') });
      });
    }
    // other reads as file does where neither name is UTF-8, has no filter, and is new in the fragment.
    const alike = (t, head) => staged(t, way, { file, at: '.git/info/attributes', rule: file, head }, (repo) => {
      write(repo, other, 'key=other\n');
      ok(repo.git('add', '-A'));
    });
    if (way !== 'apply') {
      named('refuses them beside a name alike that has no filter', (t) => refused(way, alike(t)));
      named('goes on beside a name alike, blaming neither', (t) => {
        const ready = alike(t, 'key=REDACTED');
        done(way, file, ready);
        assert.equal(existsSync(raw(ready.repo, other)), way !== 'revert');
      });
      continue;
    }
    // position reads one entry for both names, so apply may refuse here: it only must lose nothing.
    named('loses nothing hidden beside a name alike that has no filter', (t) => {
      const ready = alike(t);
      const was = tree(ready.repo.dir);
      ready.run();
      assert.deepEqual(tree(ready.repo.dir), was);
    });
    named('loses nothing beside a name alike', (t) => {
      const ready = alike(t, 'key=REDACTED');
      const was = tree(ready.repo.dir);
      if (ready.run().status !== 0) assert.deepEqual(tree(ready.repo.dir), was);
      else assert.equal(read(ready.repo, file), 'key=REDACTED\nname=b\n');
    });
  }
}
