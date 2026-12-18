import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason } from './protected-paths-fixture.mjs';

// macOS install takes a value for -B, -D, -f, -h, -l, -M, -N, and -T, and in a group the first such letter keeps the rest of
// the word, so -Bt is -B with the value t, and -Btdir is -B with the value tdir. GNU reads the same word as -t, alone or with
// the folder glued to it. BSD then has the next word as its first operand and the last word as its destination, GNU has the
// folder, and the destination of each reading counts, so the protected last word is written whichever system applies. P is
// protected with its contents; fuera and dir are folders nobody protects.
const P = '.scripts/x.mjs';
const LETTERS = ['B', 'D', 'f', 'h', 'l', 'M', 'N', 'T'];
const MESSAGE = new RegExp('^AGENTS\\.md: this command writes ".scripts", which the project protects '
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

// The letter and the t apart from the folder, the folder glued to the t, and a flag before the letter.
const SEPARATE = LETTERS.map((letter) => `install -${letter}t fuera ${P}`);
const GLUED = LETTERS.map((letter) => `install -${letter}tdir a ${P}`);
const AFTER_FLAG = [`install -vDt fuera ${P}`, `install -vBtdir a ${P}`];

const run = (command, repo) => shellWrites(command, { readings: [false], cwd: repo.dir, root: repo.dir, paths: PROTECTED });

for (const command of [...SEPARATE, ...GLUED, ...AFTER_FLAG]) {
  test(`"${command}" writes the protected last word, as BSD takes the t for the value of the letter before it`, (t) => {
    assert.equal(run(command, project(t)), '.scripts', command);
  });
  // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
  for (const client of ['claude', 'codex']) {
    test(`${client}: the protected-paths hook stops "${command}"`, (t) => {
      assert.match(reason(client, before(client, project(t), command), command), MESSAGE, command);
    });
  }
}
