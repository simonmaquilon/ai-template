// .scripts/junk-files.mjs also exports repositoryFindings(trackedPaths, gitignoreText), the pure core of the no-argument mode of
// .scripts/check-junk-files.mjs: the lines it prints are, first, each tracked path that isJunk accepts, as received and in order,
// then one English line per pattern that missingIgnoreRules returns, naming .gitignore and that pattern; [] when nothing is found.
// The module loads inside each test, so a missing file or export fails each test for its own reason. The tests of
// repositoryFindings use no git and no files; the last one runs the script in a throwaway git repository under .temp/.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { ROOT, makeRepo, run } from './support.mjs';

const MODULE = join(ROOT, '.scripts', 'junk-files.mjs');
const NORMAL = ['README.md', '.gitignore', 'src/index.js', 'src/store.js', 'docs/desktop.init', 'a/b/c.txt'];

async function load() {
  assert.ok(existsSync(MODULE), '.scripts/junk-files.mjs does not exist');
  const module = await import(pathToFileURL(MODULE).href);
  assert.equal(typeof module.repositoryFindings, 'function', 'repositoryFindings is not exported by .scripts/junk-files.mjs');
  return module;
}

// A .gitignore text with every pattern as a line of its own, except the ones named.
const gitignoreWithout = (patterns, ...omitted) => ['# junk', ...patterns.filter((pattern) => !omitted.includes(pattern)), 'dist/', ''].join('\n');

test('repositoryFindings reports each tracked junk path as received, nested or in another case, in the order received', async () => {
  const { JUNK_PATTERNS, repositoryFindings } = await load();
  const tracked = ['src/index.js', 'public/.ds_store', 'README.md', 'a/b/Thumbs.DB', 'win\\sub\\Desktop.INI', 'docs/.TRASHES/x.txt', 'notes.txt.swp'];
  const findings = repositoryFindings(tracked, gitignoreWithout(JUNK_PATTERNS));
  assert.deepEqual(findings, ['public/.ds_store', 'a/b/Thumbs.DB', 'win\\sub\\Desktop.INI', 'docs/.TRASHES/x.txt', 'notes.txt.swp']);
});

test('repositoryFindings reports exactly one line naming .gitignore and the pattern when the text lacks .Trashes', async () => {
  const { JUNK_PATTERNS, repositoryFindings } = await load();
  const findings = repositoryFindings(NORMAL, gitignoreWithout(JUNK_PATTERNS, '.Trashes'));
  assert.equal(findings.length, 1, JSON.stringify(findings));
  assert.equal(typeof findings[0], 'string');
  assert.ok(findings[0].includes('.gitignore'), findings[0]);
  assert.ok(findings[0].includes('.Trashes'), findings[0]);
});

test('repositoryFindings lists the tracked junk paths first and then one line per missing rule, in the order missingIgnoreRules gives', async () => {
  const { JUNK_PATTERNS, missingIgnoreRules, repositoryFindings } = await load();
  const text = gitignoreWithout(JUNK_PATTERNS, '*.swp', '.Trashes', 'Thumbs.db');
  const missing = missingIgnoreRules(text);
  assert.equal(missing.length, 3, JSON.stringify(missing));
  const tracked = ['docs/.DS_Store', 'src/index.js', 'x/y/Desktop.ini', 'z/._pic.png'];
  const findings = repositoryFindings(tracked, text);
  assert.equal(findings.length, 3 + missing.length, JSON.stringify(findings));
  assert.deepEqual(findings.slice(0, 3), ['docs/.DS_Store', 'x/y/Desktop.ini', 'z/._pic.png']);
  missing.forEach((pattern, index) => {
    const line = findings[3 + index];
    assert.ok(line.includes('.gitignore'), line);
    assert.ok(line.includes(pattern), `${pattern} in ${line}`);
  });
});

test('repositoryFindings returns [] for normal tracked paths and a .gitignore text holding every JUNK_PATTERNS line', async () => {
  const { JUNK_PATTERNS, repositoryFindings } = await load();
  assert.deepEqual(repositoryFindings(NORMAL, gitignoreWithout(JUNK_PATTERNS)), []);
  assert.deepEqual(repositoryFindings([], gitignoreWithout(JUNK_PATTERNS)), []);
});

// .scripts/junk-files.mjs also exports childPath(parent, entry, separator), the pure core of how check-junk-files.mjs forms
// the path of a folder entry: the path as the system resolves it from parent, with no separator after a Windows drive
// without folder such as C:, because C:\a is the root of that drive and C:a is inside its current folder.
async function loadChildPath() {
  assert.ok(existsSync(MODULE), '.scripts/junk-files.mjs does not exist');
  const { childPath } = await import(pathToFileURL(MODULE).href);
  assert.equal(typeof childPath, 'function', 'childPath is not exported by .scripts/junk-files.mjs');
  return childPath;
}

const expectChildren = (childPath, separator, cases) => {
  for (const [parent, entry, expected] of cases) assert.equal(childPath(parent, entry, separator), expected, `${parent} + ${entry}`);
};

test('childPath joins the entry with / after a folder, with or without a trailing /, a root, or a dot', async () => {
  const childPath = await loadChildPath();
  expectChildren(childPath, '/', [['out', 'a', 'out/a'], ['out/', 'a', 'out/a'], ['/', 'a', '/a'], ['.', 'a', './a']]);
});

test('childPath joins the entry with \\ after a Windows folder or drive root, with or without a trailing separator, and takes / as one too', async () => {
  const childPath = await loadChildPath();
  expectChildren(childPath, '\\', [['C:\\out', 'a', 'C:\\out\\a'], ['C:\\out\\', 'a', 'C:\\out\\a'], ['C:\\', 'a', 'C:\\a'], ['out/', 'a', 'out/a']]);
});

test('childPath appends the entry to a Windows drive without folder with no separator, so C: gives C:a and not the drive root', async () => {
  const childPath = await loadChildPath();
  expectChildren(childPath, '\\', [['C:', 'a', 'C:a'], ['z:', 'a', 'z:a']]);
});

test('childPath takes C: as a normal folder name where the separator is /', async () => {
  const childPath = await loadChildPath();
  expectChildren(childPath, '/', [['C:', 'a', 'C:/a']]);
});

test('check-junk-files without arguments, from the root or a subfolder, prints the tracked junk and a line per missing rule, and exits 1', async (t) => {
  const { JUNK_PATTERNS } = await load();
  const repo = makeRepo(t);
  for (const path of ['.DS_Store', 'a/Thumbs.db']) repo.write(path, 'x\n');
  const added = repo.git('add', '-f', '--', '.DS_Store', 'a/Thumbs.db');
  assert.equal(added.status, 0, added.stderr);
  const script = join(repo.dir, '.scripts', 'check-junk-files.mjs');
  for (const cwd of [repo.dir, join(repo.dir, 'a')]) {
    const result = run(process.execPath, [script], { cwd, timeout: 60_000 });
    const lines = result.stdout.split(/\r?\n/).filter(Boolean);
    assert.equal(result.status, 1, `${cwd}: ${result.stdout}${result.stderr}`);
    assert.equal(lines.length, 2 + JUNK_PATTERNS.length, `${cwd}: ${JSON.stringify(lines)}`);
    for (const path of ['.DS_Store', 'a/Thumbs.db']) assert.equal(lines.filter((line) => line === path).length, 1, `${path} in ${JSON.stringify(lines)}`);
    for (const pattern of JUNK_PATTERNS) {
      const rules = lines.filter((line) => line.startsWith('.gitignore has no rule') && line.includes(pattern));
      assert.equal(rules.length, 1, `${pattern} in ${JSON.stringify(lines)}`);
    }
  }
});
