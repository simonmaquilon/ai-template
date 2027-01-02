// The red evidence command that record after prints quotes each declared test path: pasted into bash with its
// placeholders filled in, a path that reads like a command substitution runs nothing and reaches the helper as it is.
// The substitution would only create an empty file in the test's repository.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { recorded } from './prompt-plan-red-fixture.mjs';
import { ok } from './prompt-plan-written-types-fixture.mjs';
import { WINDOWS, run } from './support.mjs';

const DECLARED = 't/$(touch PWNED).test.mjs';

test('prompt-plan red pasted: the printed command runs nothing a declared test path holds', { skip: WINDOWS && 'needs bash' }, (t) => {
  const { repo, after, outcome } = recorded(t, { change: false, declared: DECLARED });
  repo.write(DECLARED, 'process.exitCode = 1;\n');
  const refused = after();
  assert.equal(refused.status, 1, `${refused.stdout}${refused.stderr}`);
  const line = refused.stderr.trimEnd().split('\n').at(-1).trim();
  assert.match(line, /^node .*evidence\.mjs'? 01 red --test-path .* --expect <failure text> -- <command> <args>$/);

  // The placeholders as the user fills them in: as printed, bash takes them for redirections and runs nothing at all.
  const filled = line.replace('<failure text>', 'EXPECTED')
    .replace('<command> <args>', () => `'${process.execPath}' -e 'console.log("EXPECTED"); process.exit(1)'`);
  const pasted = run('bash', ['-c', filled], { cwd: repo.dir });
  assert.equal(existsSync(join(repo.dir, 'PWNED')), false, 'the shell ran the command inside the test path');
  ok(pasted);
  assert.deepEqual(outcome().testPaths, [DECLARED]);
});
