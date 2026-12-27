// A project that adopts the template never receives the template-only files, so no document it owns may cite one:
// the link check must pass in a repository holding every other file the template tracks. A published entry of the
// adoption note is never edited, so it may cite files a later release retired: the check skips the code-cited paths
// of each `- X.Y.Z:` entry of that note up to the version in .agents/template-version, and nothing else.

import assert from 'node:assert/strict';
import { cpSync, lstatSync, mkdirSync, readlinkSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { ADOPTION, VERSION_FILE } from '../template-files.mjs';
import { TEMPLATE_ONLY } from '../template-manifest.mjs';
import { ROOT, makeRepo, run } from './support.mjs';

const templateOnly = (path) => TEMPLATE_ONLY.some((entry) => (entry.endsWith('/') ? path.startsWith(entry) : path === entry));

test('the documentation links resolve in a project that adopts the template without its template-only files', (t) => {
  const repo = makeRepo(t);
  // makeRepo seeds .scripts with every script, template-only ones included; the adopted project starts without them.
  rmSync(join(repo.dir, '.scripts'), { recursive: true, force: true });
  const tracked = run('git', ['ls-files', '-z'], { cwd: ROOT }).stdout.split('\0').filter(Boolean);
  for (const path of tracked.filter((candidate) => !templateOnly(candidate))) {
    const source = join(ROOT, path);
    const target = join(repo.dir, path);
    mkdirSync(dirname(target), { recursive: true });
    if (lstatSync(source).isSymbolicLink()) {
      rmSync(target, { force: true });
      symlinkSync(readlinkSync(source), target);
    } else {
      cpSync(source, target);
    }
  }
  const added = repo.git('add', '-A');
  assert.equal(added.status, 0, added.stderr);
  const result = repo.script('check-doc-links.mjs');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
});

const cited = (name) => `\`.scripts/${name}.mjs\``;
const missing = (name, document = ADOPTION) => `${document} -> .scripts/${name}.mjs`;

// Runs the check over the given documents, each a list of lines, with the template version file holding `version` or,
// when null, absent, and returns what it reports as sorted "document -> target" items.
function report(t, documents, version = '10.0.0\n', eol = '\n') {
  const repo = makeRepo(t);
  if (version !== null) repo.write(VERSION_FILE, version);
  for (const [path, lines] of Object.entries(documents)) repo.write(path, lines.join(eol) + eol);
  const result = repo.script('check-doc-links.mjs');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const found = result.stdout.split('\n').filter(Boolean);
  return found.flatMap((line) => line.slice(line.indexOf(': ') + 2).split('; ')).sort();
}

test('exempts the paths of the published entries up to the adopted version, not of a later one', (t) => {
  const note = [`- 9.0.0: ${cited('earlier')}`, `- 10.0.0: ${cited('adopted')}`, `- 10.0.1: ${cited('later')}`];
  assert.deepEqual(report(t, { [ADOPTION]: note }), [missing('later')]);
});

test('exempts every line of a published entry, up to the next list item', (t) => {
  const note = [`- 9.0.0: ${cited('first')}`, `  ${cited('indented')}`, `lazy ${cited('lazy')}`,
    `  - nested ${cited('nested')}`, `- other: ${cited('next-item')}`];
  assert.deepEqual(report(t, { [ADOPTION]: note }), [missing('next-item')]);
});

test('exempts a numbered file name cited alone in a published entry, not elsewhere', (t) => {
  const note = ['- 9.0.0: `09-published.md`', '', '`09-prose.md`'];
  assert.deepEqual(report(t, { [ADOPTION]: note }), [`${ADOPTION} -> 09-prose.md`]);
});

for (const [lower, higher] of [['9.1.1', '10.0.0'], ['1.9.0', '1.10.0'], ['1.0.9', '1.0.10']]) {
  test(`exempts the ${lower} entry when the adopted version is ${higher}`, (t) => {
    assert.deepEqual(report(t, { [ADOPTION]: [`- ${lower}: ${cited('old')}`] }, `${higher}\n`), []);
  });
  test(`still reports the ${higher} entry when the adopted version is ${lower}`, (t) => {
    assert.deepEqual(report(t, { [ADOPTION]: [`- ${higher}: ${cited('new')}`] }, `${lower}\n`), [missing('new')]);
  });
}

for (const [label, eol] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  test(`still reports the paths around the published entries of a ${label} note`, (t) => {
    const note = [cited('prose'), '- 9.0.0: a', `- other: ${cited('item')}`, '- 9.0.1: b', '', cited('after-blank'),
      '- 9.0.2: c', `## ${cited('heading')}`, `  - 9.0.3: ${cited('indented')}`, `- 9.0.4 (MAJOR): ${cited('no-colon')}`];
    const expected = ['after-blank', 'heading', 'indented', 'item', 'no-colon', 'prose'].map((name) => missing(name));
    assert.deepEqual(report(t, { [ADOPTION]: note }, '10.0.0\n', eol), expected);
  });
}

// A list item ends the entry before it whatever its marker; a line that only looks like one continues the entry.
for (const marker of ['- ', '-\t', '* ', '*\t', '+ ', '+\t', '1. ', '1) ', '12. ']) {
  test(`ends a published entry at a list item that starts with ${JSON.stringify(marker)}`, (t) => {
    const note = ['- 9.0.0: a', `*emphasis* ${cited('emphasis')}`, `10.0.0 ${cited('number')}`, `${marker}${cited('item')}`];
    assert.deepEqual(report(t, { [ADOPTION]: note }), [missing('item')]);
  });
}

test('still reports a path that a published entry and the rest of the note both cite', (t) => {
  const note = [`- 9.0.0: ${cited('both')}`, '', cited('both')];
  assert.deepEqual(report(t, { [ADOPTION]: note }), [missing('both')]);
});

test('still reports the paths of a version line in any other document', (t) => {
  const documents = ['.readme/95-other.md', '.readme/old/96-template-adoption.md', 'README.md'];
  const files = Object.fromEntries(documents.map((path) => [path, [`- 9.0.0: ${cited('other')}`]]));
  assert.deepEqual(report(t, files), documents.map((path) => missing('other', path)));
});

test('still reports a broken Markdown link inside a published entry', (t) => {
  const note = ['- 9.0.0: [gone](gone.md)', '  [more](../.scripts/more.mjs)'];
  assert.deepEqual(report(t, { [ADOPTION]: note }), [`${ADOPTION} -> ../.scripts/more.mjs`, `${ADOPTION} -> gone.md`]);
});

for (const version of [null, '', '24\n', '24.0\n', 'v24.0.0\n', '24.0.0-rc.1\n', '24.0.0.1\n']) {
  const state = version === null ? 'is absent' : `holds ${JSON.stringify(version)}`;
  test(`exempts nothing when the template version file ${state}`, (t) => {
    assert.deepEqual(report(t, { [ADOPTION]: [`- 1.0.0: ${cited('retired')}`] }, version), [missing('retired')]);
  });
}

// A version line inside a fenced block is no published entry, so it exempts nothing after the closing fence.
test('still reports a path cited right after a fenced block that holds a version line', (t) => {
  const note = ['```', '- 1.0.0: example', '```', `Read ${cited('after-fence')} first.`];
  assert.deepEqual(report(t, { [ADOPTION]: note }), [missing('after-fence')]);
});

test('keeps a published entry exempt past a fenced block inside it that holds a version line', (t) => {
  const note = ['- 9.0.0: a', '```', '- 30.0.0: x', '```', cited('retired')];
  assert.deepEqual(report(t, { [ADOPTION]: note }), []);
});
