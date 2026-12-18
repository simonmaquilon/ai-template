import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason, silent } from './protected-paths-fixture.mjs';

// What an in-place sed writes is the union of two readings. GNU: -i and -I take no value but a glued suffix, -e and -f take
// one, and without them the first operand is the script; the other operands are the files. BSD and macOS: -i, and -I, its
// in-place option that treats each file on its own, take the next word as the suffix even when it starts with a dash, the
// options last until the first operand, and the script and the files follow as in GNU. In sed -e s/a/b/ -i -e docs/a.md out.txt
// the second -e is, for BSD, the suffix and docs/a.md a file sed rewrites. A protected path that either reading takes as the
// script, or as the value of -f, is only read. out.txt is a file nobody protects.
const MESSAGE = (path) => new RegExp(`^AGENTS\\.md: this command writes ${JSON.stringify(path).replaceAll('.', '\\.')}, which the project protects `
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

// The -e or -f behind a lone -i is its suffix, so the path after it is a file sed rewrites.
const SUFFIX = [['sed -e s/a/b/ -i -e docs/a.md out.txt', 'docs'], ['sed -e s/a/b/ -i -f docs/a.md out.txt', 'docs'], ['sudo sed -e s/a/b/ -i -f .scripts/a.mjs out.txt', '.scripts']];
// -I is an in-place option too, alone, with an empty suffix, glued to its suffix, or with a dash-leading word behind it.
const UPPER = [["sed -I '' -e s/a/b/ docs/a.md", 'docs'], ['sed -I -e s/a/b/ docs/a.md', 'docs'], ['sed -I.bak -e s/a/b/ config/a.json', 'config'],
  ['sed -e s/a/b/ -I -f docs/a.md out.txt', 'docs']];
// What an in-place sed writes by its destination, as before: the file after the script, whatever suffix comes between.
const WRITTEN = [['sed -i -e s/a/b/ docs/a.md', 'docs'], ["sed -i '' -e s/a/b/ docs/a.md", 'docs'], ['sed -i .bak -f x docs/a.md', 'docs'], ['sed -i.bak -e s/a/b/ docs/a.md', 'docs'],
  ['sed --in-place -e s/a/b/ docs/a.md', 'docs'], ['gsed -i -e s/a/b/ config/a.json', 'config'],
  // GNU permutes the options: the word after -i is a file there, though BSD takes it for the suffix; and a file may follow the script.
  ['sed -i docs/a.md -f x out.txt', 'docs'], ['sed -i -e s/a/b/ out.txt docs/a.md', 'docs']];
// A free file, and a sed or perl that rewrites nothing: sed without -i only reads its files, and the -I of perl is an include folder.
const FREE = ['sed -i -e s/a/b/ out.txt', "sed -i '' -e s/a/b/ out.txt", "sed -I '' -e s/a/b/ out.txt", 'sed -I -e s/a/b/ out.txt', 'sed -n p docs/a.md',
  'sed -n -f docs/a.md out.txt', 'perl -I docs -e 1 out.txt'];
// The protected path is the script or the script file in each reading, whatever the -i or -I before it takes, so sed only reads it.
const SCRIPT = ['sed -i -f docs/a.md out.txt', "sed -I '' -f docs/a.md out.txt", 'sed -i.bak -e s/a/b/ out.txt', 'sed -i -e docs/a.md out.txt',
  'sed -i --file docs/a.md out.txt', 'sed -i -nf docs/a.md out.txt'];

const run = (command, repo) => shellWrites(command, { readings: [false], cwd: repo.dir, root: repo.dir, paths: PROTECTED });
const asked = (client, repo, command, path, extra) => assert.match(reason(client, before(client, repo, command, extra), command), MESSAGE(path), command);

test('a protected path behind a lone -i, whose suffix is the next word, is written', (t) => {
  const repo = project(t);
  for (const [command, path] of SUFFIX) assert.equal(run(command, repo), path, command);
});

test('a protected path behind sed -I, the in-place option of BSD, is written', (t) => {
  const repo = project(t);
  for (const [command, path] of UPPER) assert.equal(run(command, repo), path, command);
});

test('the file an in-place sed rewrites is still written, whatever suffix the -i has', (t) => {
  const repo = project(t);
  for (const [command, path] of WRITTEN) assert.equal(run(command, repo), path, command);
});

test('an in-place sed on a free file, and a sed or perl that rewrites nothing, are no write', (t) => {
  const repo = project(t);
  for (const command of FREE) assert.equal(run(command, repo), null, command);
});

test('a protected path that is the script or the script file of an in-place sed in either reading is no write', (t) => {
  const repo = project(t);
  for (const command of SCRIPT) assert.equal(run(command, repo), null, command);
});

for (const client of ['claude', 'codex']) {
  // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
  test(`${client}: the protected-paths hook stops a protected path behind a lone -i or sed -I`, (t) => {
    const repo = project(t);
    for (const [command, path] of [...SUFFIX, ...UPPER]) asked(client, repo, command, path);
  });

  test(`${client}: the protected-paths hook keeps stopping the file an in-place sed rewrites`, (t) => {
    const repo = project(t);
    for (const [command, path] of WRITTEN) asked(client, repo, command, path);
  });

  test(`${client}: the protected-paths hook lets an in-place sed on a free file, and a sed or perl that rewrites nothing, through`, (t) => {
    const repo = project(t);
    for (const command of FREE) silent(before(client, repo, command), command);
  });

  test(`${client}: the protected-paths hook lets a protected script or script file of an in-place sed through`, (t) => {
    const repo = project(t);
    for (const command of SCRIPT) silent(before(client, repo, command), command);
  });
}

test('claude: the PowerShell and Monitor tools stop a protected path behind a lone -i', (t) => {
  const repo = project(t);
  for (const tool_name of ['PowerShell', 'Monitor']) asked('claude', repo, SUFFIX[0][0], SUFFIX[0][1], { tool_name });
});
