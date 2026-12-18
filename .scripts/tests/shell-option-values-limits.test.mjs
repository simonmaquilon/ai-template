import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { ROOT, run } from './support.mjs';

// A word of 1 MiB made of a dash, a long run of t, and a newline is the hostile input of the folder that cp, mv, install,
// and ln may take glued to -t, as in -tout: the readers of protected-paths.mjs and template-seal-creators.mjs must pass it
// in under a second. Each runs in a child process that is killed when it does not finish, so that a reader that is quadratic
// in the length of the word fails here in seconds instead of holding the whole run for minutes. The word is built inside the
// child, as a command line cannot carry 1 MiB. The command is cp "<word>" a .scripts/x.mjs, in its text or as words.
const SECONDS = 5;
const WORD = "const word = `-${'t'.repeat(2 ** 20 - 2)}\\n`;";
const url = (file) => JSON.stringify(pathToFileURL(join(ROOT, '.scripts', file)).href);
const CALLS = {
  'shellWrites of protected-paths.mjs': `${WORD}
    const { shellWrites } = await import(${url('protected-paths.mjs')});
    const start = performance.now();
    shellWrites(\`cp "\${word}" a .scripts/x.mjs\`, { readings: [false], cwd: process.cwd(), root: process.cwd(), paths: ['.scripts'] });
    console.log(performance.now() - start);`,
  'createdBy of template-seal-creators.mjs': `${WORD}
    const { createdBy } = await import(${url('template-seal-creators.mjs')});
    const start = performance.now();
    createdBy('cp', [word, 'a', '.scripts/x.mjs']);
    console.log(performance.now() - start);`,
};

for (const [label, script] of Object.entries(CALLS)) {
  test(`${label}: a word of 1 MiB that is a dash, t's, and a newline finishes in under a second`, () => {
    const result = run(process.execPath, ['--input-type=module', '-e', script], { cwd: ROOT, timeout: SECONDS * 1000 });
    assert.equal(result.status, 0, `${label} did not finish in ${SECONDS} seconds (${result.signal}): ${result.stderr}`);
    assert.ok(Number(result.stdout) < 1000, `${label}: ${result.stdout.trim()} ms`);
  });
}
