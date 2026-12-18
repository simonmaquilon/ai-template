import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason, silent } from './protected-paths-fixture.mjs';

// A lone dash is an operand, never an option: as BSD and macOS read a command, the options end at the first operand, so in
// touch - -r docs/a.md the dash is a file touch creates and the -r and the protected path behind it are operands too, which
// touch writes. A dash that is the value of the option before it stays that value, and a protected path that is only a
// reference is no write. out.txt is a file nobody protects.
const MESSAGE = (path) => new RegExp(`^AGENTS\\.md: this command writes ${JSON.stringify(path).replaceAll('.', '\\.')}, which the project protects `
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

// The option after the dash is an operand, so the protected path behind it is written.
const AFTER_DASH = [['touch - -r docs/a.md', 'docs'], ['touch - --reference docs/a.md', 'docs'], ['touch - -d docs/a.md', 'docs'], ['touch -a - -r config/a.json', 'config'],
  ['truncate -s 0 - -r docs/a.md', 'docs'], ['sudo touch - -r .scripts/a.mjs', '.scripts']];
// The dash is the value of the option before it, so the operand after it is still the destination.
const AS_VALUE = [['touch -r - docs/a.md', 'docs'], ['touch -d - .codex/x', '.codex']];
// The dash is an operand and the protected path is only the reference before it, or no word of the command.
const READS = ['touch -r docs/a.md -', 'touch -r docs/a.md - out.txt', 'touch - out.txt'];

const run = (command, repo) => shellWrites(command, { readings: [false], cwd: repo.dir, root: repo.dir, paths: PROTECTED });
const asked = (client, repo, command, path, extra) => assert.match(reason(client, before(client, repo, command, extra), command), MESSAGE(path), command);

test('a protected path behind a lone dash, and the option that follows it, is written', (t) => {
  const repo = project(t);
  for (const [command, path] of AFTER_DASH) assert.equal(run(command, repo), path, command);
});

test('a lone dash that is the value of an option is no operand, and the destination after it is written', (t) => {
  const repo = project(t);
  for (const [command, path] of AS_VALUE) assert.equal(run(command, repo), path, command);
});

test('a protected path that is only the reference before a lone dash is no write', (t) => {
  const repo = project(t);
  for (const command of READS) assert.equal(run(command, repo), null, command);
});

for (const client of ['claude', 'codex']) {
  // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
  test(`${client}: the protected-paths hook stops a protected path behind a lone dash`, (t) => {
    const repo = project(t);
    for (const [command, path] of AFTER_DASH) asked(client, repo, command, path);
  });

  test(`${client}: the protected-paths hook keeps stopping the destination after a lone dash that is an option value`, (t) => {
    const repo = project(t);
    for (const [command, path] of AS_VALUE) asked(client, repo, command, path);
  });

  test(`${client}: the protected-paths hook lets a protected reference through before a lone dash`, (t) => {
    const repo = project(t);
    for (const command of READS) silent(before(client, repo, command), command);
  });
}

test('claude: the PowerShell and Monitor tools stop a protected path behind a lone dash', (t) => {
  const repo = project(t);
  for (const tool_name of ['PowerShell', 'Monitor']) {
    for (const [command, path] of AFTER_DASH.slice(0, 2)) asked('claude', repo, command, path, { tool_name });
  }
});
