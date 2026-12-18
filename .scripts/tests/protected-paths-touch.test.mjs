import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason, silent } from './protected-paths-fixture.mjs';

// touch only reads what its -r, -d, -t, and -A options take, a reference file or a time, so that value is no write, but
// only while the option comes before the first operand, as in BSD and macOS: after it, as in touch out.txt -r docs/a.md,
// the -r is an operand and so is the path behind it, which touch writes. The value here names a protected path, which no
// time does, to show that the reader skips it whatever it holds.
const VALUE = 'docs/a.md';
const MESSAGE = (path) => new RegExp(`^AGENTS\\.md: this command writes ${JSON.stringify(path)}, which the project protects `
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');
const SEPARATED = ['-r', '-d', '-t', '-A'].map((option) => `touch ${option} ${VALUE} out.txt`);
const ELSEWHERE = [`sudo touch -r ${VALUE} out.txt`, `/usr/bin/touch -a -d ${VALUE} out.txt`, `touch -c -m -t ${VALUE} out.txt`];
// A grouped short option that ends in one of the four, and the long forms, as template-seal-creators.mjs reads touch.
const GROUPED_AND_LONG = [`touch -ar ${VALUE} out.txt`, `touch -mr ${VALUE} out.txt`, `touch --reference ${VALUE} out.txt`, `touch --date ${VALUE} out.txt`];
// The value glued to its option, or after an equals sign, is skipped today, because every word that starts with a dash is.
const ATTACHED = [`touch -r${VALUE} out.txt`, 'touch -ddocs out.txt', 'touch -t202001010000 out.txt', 'touch -Adocs out.txt',
  `touch --reference=${VALUE} out.txt`, 'touch --date=docs out.txt'];
// The path found is the operand, never the reference that comes before it.
const BEHIND_REFERENCE = [[`touch -r ${VALUE} config/new.json`, 'config'], [`touch -d ${VALUE} out.txt .codex/x`, '.codex'], [`sudo touch -t ${VALUE} .scripts/a.mjs`, '.scripts']];
// What touch writes: each operand, whatever its options hold.
const OPERANDS = [['touch docs/b.md', 'docs'], ['touch -r out.txt docs/b.md', 'docs'], [`touch -r ${VALUE} ${VALUE}`, 'docs'], ['touch -c -d 2020-01-01 docs/b.md', 'docs'],
  ['touch -t 202001010000 .scripts/a.mjs', '.scripts'], ['touch -r out.txt -- docs/b.md', 'docs'], ['touch -- docs/b.md', 'docs'], ['touch -a -m docs/b.md', 'docs'],
  ['touch out.txt docs/b.md -r y', 'docs'], ['touch -ar out.txt docs/b.md', 'docs'], ['sudo touch -r out.txt config/new.json', 'config'],
  [`touch out.txt -r ${VALUE}`, 'docs']];
// The other writers, whose options are flags or whose value is the path they write, keep reading every word that is no option as written.
const OTHER_WRITERS = [['rm -r docs/a.md', 'docs'], ['rm -d docs', 'docs'], ['mv -t config a.txt', 'config'], ['mkdir -m 755 docs/new', 'docs'],
  ['chmod -R go-w .scripts', '.scripts'], ['tee -a docs/b.md', 'docs']];

const run = (command, repo, readings = [false]) => shellWrites(command, { readings, cwd: repo.dir, root: repo.dir, paths: PROTECTED });

test('the reference file or time that -r, -d, -t, and -A give touch is no write, in the separate form', (t) => {
  const repo = project(t);
  for (const command of [...SEPARATED, ...ELSEWHERE]) assert.equal(run(command, repo), null, command);
  for (const command of SEPARATED) assert.equal(run(command, repo, [true]), null, `PowerShell: ${command}`);
});

test('a grouped short option that ends in -r, -d, -t, or -A, and --reference and --date, take their value too', (t) => {
  const repo = project(t);
  for (const command of GROUPED_AND_LONG) assert.equal(run(command, repo), null, command);
  assert.equal(run(`touch -ar ${VALUE} config/new.json`, repo), 'config');
});

test('the path found for touch is its operand, not the protected reference that comes before it', (t) => {
  const repo = project(t);
  for (const [command, path] of BEHIND_REFERENCE) assert.equal(run(command, repo), path, command);
});

test('a value glued to its option, or after an equals sign, is no write', (t) => {
  const repo = project(t);
  for (const command of ATTACHED) assert.equal(run(command, repo), null, command);
});

test('touch writes each operand it names, whatever the reference its options give, and the other writers read their words as before', (t) => {
  const repo = project(t);
  for (const [command, path] of [...OPERANDS, ...OTHER_WRITERS]) assert.equal(run(command, repo), path, command);
});

for (const client of ['claude', 'codex']) {
  // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
  test(`${client}: the protected-paths hook lets touch read a protected path as the value of an option, and names the operand it writes`, (t) => {
    const repo = project(t);
    for (const command of [...SEPARATED, ...ELSEWHERE]) silent(before(client, repo, command), command);
    for (const [command, path] of BEHIND_REFERENCE) assert.match(reason(client, before(client, repo, command), command), MESSAGE(path), command);
  });

  test(`${client}: the protected-paths hook keeps stopping touch on a protected operand, and lets a glued value through`, (t) => {
    const repo = project(t);
    for (const command of ATTACHED) silent(before(client, repo, command), command);
    for (const [command, path] of OPERANDS) assert.match(reason(client, before(client, repo, command), command), MESSAGE(path), command);
  });
}

test('claude: the PowerShell and Monitor tools judge a touch reference as the Bash tool does', (t) => {
  const repo = project(t);
  for (const tool_name of ['PowerShell', 'Monitor']) {
    for (const command of SEPARATED) silent(before('claude', repo, command, { tool_name }), `${tool_name}: ${command}`);
    for (const [command, path] of BEHIND_REFERENCE.slice(0, 2)) assert.match(reason('claude', before('claude', repo, command, { tool_name }), command), MESSAGE(path), `${tool_name}: ${command}`);
  }
});

test('claude: the PowerShell and Monitor tools keep stopping touch on a protected operand', (t) => {
  const repo = project(t);
  for (const tool_name of ['PowerShell', 'Monitor']) {
    for (const [command, path] of OPERANDS.slice(0, 3)) assert.match(reason('claude', before('claude', repo, command, { tool_name }), command), MESSAGE(path), `${tool_name}: ${command}`);
  }
});
