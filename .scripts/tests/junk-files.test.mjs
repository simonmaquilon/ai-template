// .scripts/junk-files.mjs names the system junk files (JUNK_PATTERNS), tells whether a path holds one (isJunk), and lists the patterns a .gitignore lacks (missingIgnoreRules);
// .scripts/check-junk-files.mjs reports the junk under the paths it receives, or in the files this repository tracks. The module loads inside each test, so a missing file
// fails each test for its own reason. Temporary trees live in one folder per test under .temp/, which the test removes by its exact name.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { ROOT, WINDOWS, run } from './support.mjs';

const EXPECTED = ['.DS_Store', '.AppleDouble', '.LSOverride', '._*', '.Spotlight-V100', '.Trashes', '.fseventsd', 'Thumbs.db', 'ehthumbs.db', 'Desktop.ini', '$RECYCLE.BIN', '.directory', '.Trash-*', '*.swp', '*.swo', '*~'];
const MODULE = join(ROOT, '.scripts', 'junk-files.mjs');
const CHECK = join('.scripts', 'check-junk-files.mjs');
const sorted = (list) => [...list].sort();

async function load() {
  assert.ok(existsSync(MODULE), '.scripts/junk-files.mjs does not exist');
  return import(pathToFileURL(MODULE).href);
}

function check(args) {
  assert.ok(existsSync(join(ROOT, CHECK)), '.scripts/check-junk-files.mjs does not exist');
  return run(process.execPath, [CHECK, ...args], { cwd: ROOT, timeout: 60_000 });
}

function fixture(t) {
  mkdirSync(join(ROOT, '.temp'), { recursive: true });
  const dir = mkdtempSync(join(ROOT, '.temp', 'junk-files-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return {
    dir,
    rel: (path) => relative(ROOT, join(dir, path)),
    put(path) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), 'x\n');
    },
    mkdir: (path) => mkdirSync(join(dir, path), { recursive: true }),
  };
}

const reported = (result) => result.stdout.split(/\r?\n/).filter(Boolean).map((line) => line.replaceAll('\\', '/'));

test('JUNK_PATTERNS holds exactly the sixteen base-name patterns, with * as the only wildcard', async () => {
  const { JUNK_PATTERNS } = await load();
  assert.deepEqual(sorted(JUNK_PATTERNS), sorted(EXPECTED));
  for (const pattern of JUNK_PATTERNS) assert.match(pattern, /^[^/\\?[\]{}]+$/, `${pattern} is not a plain base-name pattern`);
});

test('isJunk accepts a path with any segment that matches a pattern, ignoring case and either separator', async () => {
  const { isJunk } = await load();
  const junk = ['.DS_Store', 'public/.ds_store', 'a\\Thumbs.DB', 'x/._foo', '.Trashes/y', 'notes.txt.swp', 'desktop.ini', 'a/b/$recycle.bin/c.txt', '.Trash-1000/files/f',
    'old.swo', 'draft.md~', 'dir/.fseventsd', '.spotlight-v100', 'x/.AppleDouble/y', '.LSOverride', 'ehthumbs.db', 'p/.directory'];
  for (const path of junk) assert.equal(isJunk(path), true, path);
});

test('isJunk rejects names that only resemble a pattern', async () => {
  const { isJunk } = await load();
  const clean = ['store.js', 'desktop.init', 'DS_Store.md', 'a.swpx', 'thumbs.dbx', 'src/_.x', 'src/index.js', 'a/b/c.txt', '.gitignore', '.Trash', '.DS_Store.bak', 'my.DS_Store'];
  for (const path of clean) assert.equal(isJunk(path), false, path);
});

test('isJunk matches each pattern against the whole base name, with * standing for any run of characters and . only for itself', async () => {
  const { JUNK_PATTERNS, isJunk } = await load();
  for (const pattern of JUNK_PATTERNS) {
    const name = pattern.replaceAll('*', 'x');
    assert.equal(isJunk(name), true, name);
    if (name.includes('.')) assert.equal(isJunk(name.replaceAll('.', '_')), false, `${name.replaceAll('.', '_')} is not ${pattern}`);
    assert.equal(isJunk(`dir/${name.toUpperCase()}`), true, name.toUpperCase());
    assert.equal(isJunk(`dir\\${name}\\child`), true, `${name} as a folder`);
    if (!pattern.startsWith('*')) assert.equal(isJunk(`x${name}`), false, `x${name}`);
    if (!pattern.endsWith('*')) assert.equal(isJunk(`${name}x`), false, `${name}x`);
  }
});

test('missingIgnoreRules lists every pattern when the text names none of them as a line of its own', async () => {
  const { JUNK_PATTERNS, missingIgnoreRules } = await load();
  for (const text of ['', '\n\n', 'dist/\n.temp/\n', '# .DS_Store\ncache/.DS_Store\n.DS_Store.bak\n!Thumbs.db\nx .Trashes\n']) {
    assert.deepEqual(sorted(missingIgnoreRules(text)), sorted(JUNK_PATTERNS), JSON.stringify(text));
  }
  const some = sorted(missingIgnoreRules('.DS_Store\n*.swp\n'));
  assert.deepEqual(some, sorted(JUNK_PATTERNS.filter((pattern) => !['.DS_Store', '*.swp'].includes(pattern))));
});

test('missingIgnoreRules returns [] when every pattern is a line, ignoring case, trailing spaces, a trailing slash, and other lines', async () => {
  const { JUNK_PATTERNS, missingIgnoreRules } = await load();
  assert.deepEqual(missingIgnoreRules(['# junk', ...JUNK_PATTERNS, 'dist/'].join('\n')), []);
  assert.deepEqual(missingIgnoreRules(JUNK_PATTERNS.map((pattern) => `${pattern.toUpperCase()}  `).join('\r\n')), []);
  assert.deepEqual(missingIgnoreRules(JUNK_PATTERNS.map((pattern) => `${pattern.toLowerCase()}/`).join('\n')), []);
});

const GITIGNORE = readFileSync(join(ROOT, '.gitignore'), 'utf8');

test('the root .gitignore carries every junk pattern as a line of its own', () => {
  const lines = new Set(GITIGNORE.split('\n').map((line) => line.trimEnd().replace(/\/$/, '').toLowerCase()));
  assert.deepEqual(EXPECTED.filter((pattern) => !lines.has(pattern.toLowerCase())), []);
});

test('missingIgnoreRules finds nothing missing in the real root .gitignore', async () => {
  const { missingIgnoreRules } = await load();
  assert.deepEqual(missingIgnoreRules(GITIGNORE), []);
});

test('check-junk-files prints each junk file and folder under the given paths, one per line, and exits 1', (t) => {
  const f = fixture(t);
  const junk = ['tree/.DS_Store', 'tree/public/.ds_store', 'tree/sub/Thumbs.db', 'tree/sub/deep/notes.txt.swp', 'tree/._pic.png', 'lone/Desktop.ini'];
  for (const path of [...junk, 'tree/normal.txt', 'tree/store.js', 'tree/sub/desktop.init']) f.put(path);
  f.mkdir('tree/.Trashes');
  const result = check([f.rel('tree'), f.rel('lone/Desktop.ini')]);
  assert.equal(result.status, 1, result.stderr);
  const lines = reported(result);
  for (const path of [...junk, 'tree/.Trashes']) assert.equal(lines.filter((line) => line.endsWith(path)).length, 1, `${path} in ${JSON.stringify(lines)}`);
  assert.equal(lines.length, junk.length + 1, JSON.stringify(lines));
});

test('check-junk-files exits 0 with no output when the paths hold no junk', (t) => {
  const f = fixture(t);
  for (const path of ['tree/normal.txt', 'tree/store.js', 'tree/sub/desktop.init', 'tree/sub/a.swpx', 'tree/src/_.x']) f.put(path);
  const result = check([f.rel('tree')]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
});

test('check-junk-files exits non-zero and names a path that does not exist', (t) => {
  const f = fixture(t);
  f.put('tree/normal.txt');
  const result = check([f.rel('tree'), f.rel('no-such-folder')]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no-such-folder/);
});

test('check-junk-files does not follow symbolic links', (t) => {
  const f = fixture(t);
  f.put('outside/.DS_Store');
  f.put('tree/normal.txt');
  try {
    symlinkSync(join(f.dir, 'outside'), join(f.dir, 'tree', 'linked'), WINDOWS ? 'junction' : 'dir');
  } catch (error) {
    t.skip(`cannot create a directory link: ${error.code}`);
    return;
  }
  const result = check([f.rel('tree')]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout, '');
});

test('check-junk-files without arguments finds no junk among the tracked files and no missing rule in this repository', () => {
  const result = check([]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout, '');
});
