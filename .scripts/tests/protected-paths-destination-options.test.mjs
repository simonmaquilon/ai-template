import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason, silent } from './protected-paths-fixture.mjs';

// cp and install put their files in the last operand, and an option may come behind it. Read as GNU does, with options at
// any position, the destination of install a docs/a.md -m 644 is docs/a.md and the 644 the value of -m; read as BSD and
// macOS do, with options only before the first operand, the destination is the 644. Each reading's destination counts as
// written, so the protected one is found whichever the system applies. out.txt is a file nobody protects.
const MESSAGE = (path) => new RegExp(`^AGENTS\\.md: this command writes ${JSON.stringify(path).replaceAll('.', '\\.')}, which the project protects `
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

// GNU's destination: an option with a value behind it, which the BSD reading takes for operands.
const GNU = [['install a docs/a.md -m 644', 'docs'], ['cp a docs/a.md -S .bak', 'docs'], ['sudo install a .scripts/a.mjs -m 644', '.scripts'], ['cp -v a config/a.json -S .bak', 'config']];
// BSD's destination: the last word, an option or its value included, which the GNU reading takes for the value of the option before it.
const BSD = [['cp a out.txt -S docs/a.md', 'docs'], ['install a out.txt -m docs/a.md', 'docs'], ['cp a docs/a.md -v', 'docs'], ['cp a docs/a.md', 'docs'], ['install -m 644 a docs/a.md', 'docs']];
// A protected path that is only a source, whichever reading is applied, is read and not written.
const READS = ['cp docs/a.md out.txt', 'install -m 644 a out.txt', 'cp docs/a.md out.txt -S .bak', 'install docs/a.md out.txt -m 644', 'cp docs/a.md out.txt -v'];

const run = (command, repo) => shellWrites(command, { readings: [false], cwd: repo.dir, root: repo.dir, paths: PROTECTED });
const asked = (client, repo, command, path) => assert.match(reason(client, before(client, repo, command), command), MESSAGE(path), command);

test('the destination before an option and its value is written, as GNU reads cp and install', (t) => {
  const repo = project(t);
  for (const [command, path] of GNU) assert.equal(run(command, repo), path, command);
});

test('the last word is still a destination, as BSD and macOS read cp and install', (t) => {
  const repo = project(t);
  for (const [command, path] of BSD) assert.equal(run(command, repo), path, command);
});

test('a protected path that cp or install only reads is no write', (t) => {
  const repo = project(t);
  for (const command of READS) assert.equal(run(command, repo), null, command);
});

for (const client of ['claude', 'codex']) {
  // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
  test(`${client}: the protected-paths hook stops a protected destination that an option and its value follow`, (t) => {
    const repo = project(t);
    for (const [command, path] of GNU) asked(client, repo, command, path);
  });

  test(`${client}: the protected-paths hook keeps stopping a protected last word as the destination`, (t) => {
    const repo = project(t);
    for (const [command, path] of BSD) asked(client, repo, command, path);
  });

  test(`${client}: the protected-paths hook lets a protected source of cp or install through`, (t) => {
    const repo = project(t);
    for (const command of READS) silent(before(client, repo, command), command);
  });
}
