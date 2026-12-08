// recordObservation runs unconfined in a folder a confined command can write, so it never writes through a symbolic link:
// a link at .temp, at .temp/playwright-cli or at the mark itself makes it warn on stderr and leave the target as it was.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { OBSERVED_FILE, recordObservation } from '../browser-observed.mjs';
import { ROOT } from './support.mjs';

// A throwaway repository root and a `target` folder beside it, which a link leads to.
function linked(t, build) {
  mkdirSync(join(ROOT, '.temp'), { recursive: true });
  const dir = mkdtempSync(join(ROOT, '.temp', 'observed-link-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const target = join(dir, 'target');
  mkdirSync(target);
  const root = join(dir, 'root');
  mkdirSync(root);
  build(root, target);
  return { root, target };
}

function record(t, root) {
  const errors = t.mock.method(console, 'error', () => {});
  recordObservation(root);
  assert.equal(errors.mock.callCount(), 1, 'it warns once on stderr');
  assert.match(String(errors.mock.calls[0].arguments[0]), /symbolic link|ELOOP/);
}

test('a symbolic link at .temp, or at .temp/playwright-cli, makes recordObservation write nothing in its target', (t) => {
  const top = linked(t, (root, target) => symlinkSync(target, join(root, '.temp'), 'dir'));
  record(t, top.root);
  assert.deepEqual(readdirSync(top.target), [], '.temp led to the target');
  const inner = linked(t, (root, target) => {
    mkdirSync(join(root, '.temp'));
    symlinkSync(target, join(root, '.temp', 'playwright-cli'), 'dir');
  });
  record(t, inner.root);
  assert.deepEqual(readdirSync(inner.target), [], '.temp/playwright-cli led to the target');
});

test('a symbolic link as the mark itself leaves the file it leads to as it was', (t) => {
  const { root, target } = linked(t, (folder, where) => {
    mkdirSync(join(folder, '.temp', 'playwright-cli'), { recursive: true });
    writeFileSync(join(where, 'precious.txt'), 'untouched');
    symlinkSync(join(where, 'precious.txt'), join(folder, ...OBSERVED_FILE.split('/')));
  });
  record(t, root);
  assert.equal(readFileSync(join(target, 'precious.txt'), 'utf8'), 'untouched');
  assert.equal(existsSync(join(target, 'precious.txt')), true);
});
