// Helpers for the path-folding tests, where a guarded path must stay guarded in every spelling the disk reads as the same
// name. APFS folds more than letter case: the long s (U+017F) is s, the Kelvin sign is k, both sharp s are ss, and a
// ligature is its letters, but the dotless i is no i.

import assert from 'node:assert/strict';
import { lstatSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, run } from './support.mjs';

export const LONG_S = '\u017F';
export const KELVIN = '\u212A';
export const SHARP_S = '\u00DF';
export const CAPITAL_SHARP_S = '\u1E9E';
export const FI = '\uFB01';
export const FL = '\uFB02';
export const ST = '\uFB06';
export const DOTLESS_I = '\u0131';

// same(name, variant) says whether the disk that holds the throwaway projects reads both as one name, whatever the
// platform. check(name, variant, ask, guarded) requires the guarded answer for a variant that is the same name and, on
// a disk that tells letter case apart, the answer the upper-case spelling gets there; on a disk that folds letter case
// but not the variant, as NTFS may, it skips the test. A skipped test reports no later failure, so nothing that every
// disk must pass follows a check that may skip.
export function disk(t) {
  mkdirSync(join(ROOT, '.temp'), { recursive: true });
  const dir = mkdtempSync(join(ROOT, '.temp', 'path-folding-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const at = (path) => join(dir, path.replaceAll('/', '-'));
  const same = (name, variant) => {
    writeFileSync(at(name), '');
    const found = lstatSync(at(variant), { throwIfNoEntry: false }) !== undefined;
    rmSync(at(name));
    return found;
  };
  const check = (name, variant, ask, guarded) => {
    if (same(name, variant)) assert.equal(ask(variant), guarded, variant);
    else if (!same(name, name.toUpperCase())) assert.equal(ask(variant), ask(name.toUpperCase()), variant);
    else t.skip(`this disk folds letter case but not ${variant}`);
  };
  return { same, check };
}

// How many times one call of an export of the project's own copy of a script normalizes a text that ends in `name`, in a
// process of its own, the only one that holds the counting String.prototype.normalize.
export function normalizations(repo, script, expression, name) {
  const code = `import * as script from './.scripts/${script}';
    const { normalize } = String.prototype;
    let count = 0;
    String.prototype.normalize = function (...args) {
      if (this.endsWith(${JSON.stringify(name)})) count++;
      return normalize.apply(this, args);
    };
    script.${expression};
    console.log(count);`;
  const result = run(process.execPath, ['--input-type=module', '-e', code], { cwd: repo.dir });
  assert.equal(result.status, 0, result.stderr);
  return Number(result.stdout);
}
