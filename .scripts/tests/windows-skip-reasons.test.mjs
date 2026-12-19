import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

// The hook tests also run simulating Windows on any other system (run-checks.mjs). A test that the real system decides, such
// as one that needs symbolic links, POSIX file modes, or a file name a Windows file system refuses, does not run there: it
// skips itself because WINDOWS is true. A skip without a reason shows in the report as a bare skip, which a reader of a
// simulated run cannot tell from a test that stopped running by mistake, so each says why, as `skip: WINDOWS && 'reason'`.
// This reads each skip option whose condition names WINDOWS or `unprotected`, the variable that holds WINDOWS or a superuser
// check, and has no quoted reason before the comma or brace that ends it; a condition kept in another variable is not read.
// The prompt-plan tests are not part of the simulated step.
const TESTS = join(ROOT, '.scripts', 'tests');
const withoutReason = /\bskip:\s*(?![^,}]*['"`])[^,}]*\b(?:WINDOWS|unprotected)\b[^,}]*(?=[,}])/g;

test('a hook test skipped because the platform is Windows says why', () => {
  const found = readdirSync(TESTS).filter((name) => name.endsWith('.mjs') && !name.startsWith('prompt-plan-')).flatMap((name) => {
    const source = readFileSync(join(TESTS, name), 'utf8');
    return [...source.matchAll(withoutReason)].map((match) => `${name}:${source.slice(0, match.index).split('\n').length}`);
  });
  assert.deepEqual(found, [], `a skip because of WINDOWS needs its reason, as in "skip: WINDOWS && 'symbolic links need a POSIX file system'": ${found.join(', ')}`);
});
