import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason } from './protected-paths-fixture.mjs';

// mv writes the folder that -t, --target-directory, or --target-directory= names, as GNU reads it, with the option at any
// position, alone, last in a group such as -ft or -vt, or with the folder glued to the t. Every operand of mv counts as written
// too, since moving removes it, so a protected source is a write, but the folder of such an option must count as well.
// .scripts is protected with its contents; x is a file nobody protects.
const TARGETS = ['mv -t.scripts x', 'mv -ft.scripts x', 'mv -vt.scripts x', 'mv --target-directory=.scripts x', 'mv x -t.scripts'];
// What the reader already finds and must keep finding: the folder in its own word, and a protected source.
const GUARDS = ['mv -t .scripts x', 'mv .scripts/a b'];
const MESSAGE = new RegExp('^AGENTS\\.md: this command writes ".scripts", which the project protects '
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

const run = (command, repo) => shellWrites(command, { readings: [false], cwd: repo.dir, root: repo.dir, paths: PROTECTED });

for (const command of [...TARGETS, ...GUARDS]) {
  test(`"${command}" writes the protected path`, (t) => assert.equal(run(command, project(t)), '.scripts', command));
  // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
  for (const client of ['claude', 'codex']) {
    test(`${client}: the protected-paths hook stops "${command}"`, (t) => {
      assert.match(reason(client, before(client, project(t), command), command), MESSAGE, command);
    });
  }
}
