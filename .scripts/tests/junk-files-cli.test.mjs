// .scripts/check-junk-files.mjs, given paths, exits 2 and names on stderr each argument it cannot check: a path that does not
// exist, one that goes through a file, and a symbolic link, which it neither follows nor takes for clean. Each test makes its
// own folder under .temp/ and removes it by its exact name; a test skips when the platform cannot create the link it needs.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import test from 'node:test';
import { HOST_WINDOWS, ROOT, WINDOWS, run } from './support.mjs';

const CHECK = join('.scripts', 'check-junk-files.mjs');

function fixture(t) {
  mkdirSync(join(ROOT, '.temp'), { recursive: true });
  const dir = mkdtempSync(join(ROOT, '.temp', 'junk-files-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return {
    dir,
    rel: (path) => relative(ROOT, join(dir, path)),
    put(path) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), 'x\n');
    },
    // Makes the link, or skips the test and answers false when the platform does not allow it.
    link(t, target, name) {
      try {
        symlinkSync(join(dir, target), join(dir, name), WINDOWS ? 'junction' : 'dir');
        return true;
      } catch (error) {
        t.skip(`cannot create a link: ${error.code}`);
        return false;
      }
    },
  };
}

function check(argument) {
  assert.ok(existsSync(join(ROOT, CHECK)), '.scripts/check-junk-files.mjs does not exist');
  return run(process.execPath, [CHECK, argument], { cwd: ROOT, timeout: 60_000 });
}

test('check-junk-files exits 2, naming it, for an argument that is a link to a folder holding junk, and does not follow it', (t) => {
  const f = fixture(t);
  f.put('outside/.DS_Store');
  if (!f.link(t, 'outside', 'linked')) return;
  const result = check(f.rel('linked'));
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.ok(result.stderr.includes(f.rel('linked')), result.stderr);
  assert.equal(result.stdout, '');
});

test('check-junk-files exits 2, naming it, for an argument that is a link to a folder holding junk and ends with a path separator, and does not follow it', (t) => {
  const f = fixture(t);
  f.put('outside/.DS_Store');
  if (!f.link(t, 'outside', 'linked')) return;
  const argument = f.rel('linked') + sep;
  const result = check(argument);
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.ok(result.stderr.includes(argument), result.stderr);
  assert.equal(result.stdout, '');
});

test('check-junk-files exits 2, naming it, for an argument that is a link to nothing', (t) => {
  const f = fixture(t);
  if (!f.link(t, 'missing-target', 'dangling')) return;
  const result = check(f.rel('dangling'));
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.ok(result.stderr.includes(f.rel('dangling')), result.stderr);
  assert.equal(result.stdout, '');
});

test('check-junk-files exits 2, naming it, for an argument whose path goes through a file', (t) => {
  const f = fixture(t);
  f.put('tree/normal.txt');
  const argument = join(f.rel('tree/normal.txt'), 'x');
  const result = check(argument);
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.ok(result.stderr.includes(argument), result.stderr);
  assert.equal(result.stdout, '');
});

test('check-junk-files exits exactly 2, naming it, for an argument that does not exist', (t) => {
  const f = fixture(t);
  const argument = f.rel('no-such-folder');
  const result = check(argument);
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.ok(result.stderr.includes(argument), result.stderr);
  assert.equal(result.stdout, '');
});

// real/a is a folder, x links to it, real/out holds junk, and a file named out sits next to x: through x, the system takes
// .. to real, while the text of the path alone takes it to the folder that holds x.
function linkedTree(t) {
  const f = fixture(t);
  mkdirSync(join(f.dir, 'real', 'a'), { recursive: true });
  f.put('real/out/.DS_Store');
  f.put('out');
  return f.link(t, join('real', 'a'), 'x') ? f : null;
}

test('check-junk-files exits 1, naming the junk the system resolves, for an argument that goes through a link and ends with ..', { skip: HOST_WINDOWS && 'Windows resolves .. on the path text before reaching the disk' }, (t) => {
  const f = linkedTree(t);
  if (!f) return;
  const result = check(f.rel('x') + sep + '..');
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.ok(result.stdout.split(/\r?\n/).some((line) => line.endsWith(join('out', '.DS_Store'))), result.stdout);
});

test('check-junk-files exits 1, naming the junk the system resolves, for an argument that goes through a link and then .. into a folder', { skip: HOST_WINDOWS && 'Windows resolves .. on the path text before reaching the disk' }, (t) => {
  const f = linkedTree(t);
  if (!f) return;
  const result = check(f.rel('x') + sep + '..' + sep + 'out');
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.ok(result.stdout.split(/\r?\n/).some((line) => line.endsWith('.DS_Store')), result.stdout);
});

test('check-junk-files exits 2, naming it, for an argument that is a file and ends with a path separator', { skip: HOST_WINDOWS && 'win32 accepts a trailing separator after a file' }, (t) => {
  const f = fixture(t);
  f.put('plain.txt');
  const argument = f.rel('plain.txt') + sep;
  const result = check(argument);
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.ok(result.stderr.includes(argument), result.stderr);
  assert.equal(result.stdout, '');
});
