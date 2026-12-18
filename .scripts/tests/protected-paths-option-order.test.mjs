import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason, silent } from './protected-paths-fixture.mjs';

// A POSIX command recognizes its options only before its first operand, as BSD and macOS do: from there on every word is
// an operand, a dash included, so a protected path behind a late -r or --reference is written, not read; the value of an
// option that does come first is skipped even when it starts with a dash. A PowerShell cmdlet takes its parameters
// anywhere, and when in doubt a path it may write counts as written. out.txt is a file nobody protects.
const MESSAGE = (path) => new RegExp(`^AGENTS\\.md: this command writes ${JSON.stringify(path).replaceAll('.', '\\.')}, which the project protects `
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

// The option comes after an operand, so it names no reference and the protected path behind it is written.
const LATE = [['touch out.txt -r docs/a.md', 'docs'], ['touch out.txt --reference docs/a.md', 'docs'], ['touch out.txt -d docs/a.md', 'docs'],
  ['truncate -s 0 out.txt -r docs/a.md', 'docs'], ['truncate out.txt --reference docs/a.md', 'docs'], ['chmod 644 out.txt --reference docs/a.md', 'docs'],
  ['chown me out.txt --reference docs/a.md', 'docs'], ['chgrp staff out.txt --reference docs/a.md', 'docs'], ['sed -i s/a/b/ out.txt -f docs/a.md', 'docs'],
  ['sudo touch out.txt -r .scripts/a.mjs', '.scripts']];
// A parameter the cmdlet does not know takes the next word as its value, even when it spells a parameter the cmdlet does know.
const POWERSHELL_LATE = [["Set-Content -Exclude '-value' docs/a.md x", 'docs'], ["Add-Content -Exclude '-value' docs/a.md x", 'docs'],
  ["Out-File -Encoding '-inputobject' docs/a.md x", 'docs'], ["sc -Exclude '-value' config/a.json x", 'config']];
// The long and grouped forms that take a value, and a PowerShell alias of -Value: no write of the path they read.
const READS = ['sed -i --file docs/a.md out.txt', 'sed -i --file=docs/a.md out.txt', 'sed -i -nf docs/a.md out.txt',
  'sed --in-place --file docs/a.md out.txt', 'truncate -cr docs/a.md out.txt', 'sudo truncate -cr .scripts/a.mjs out.txt'];
const POWERSHELL_READS = ['New-Item -ItemType SymbolicLink -Path out.txt -Target docs/a.md', 'New-Item -Path out.txt -Target docs/a.md', 'ni -Path out.txt -target docs/a.md',
  'New-Item -ItemType SymbolicLink -Path out.txt -Value docs/a.md', 'Set-Content out.txt -Value docs/a.md', 'Set-Content -Path out.txt -Value docs/a.md'];
// The protected path is the destination, whatever the value or the alias beside it.
const POWERSHELL_DESTINATIONS = [['New-Item -Path docs/a.md -Target out.txt', 'docs'], ['New-Item -ItemType SymbolicLink -Path docs/a.md -Target out.txt', 'docs'],
  ['New-Item -Target out.txt -Path docs/a.md', 'docs'], ['ni docs/a.md -Target out.txt', 'docs']];
const POSIX_DESTINATIONS = [["touch -d '-1 hour' docs/a.md", 'docs'], ['touch -r -r docs/a.md', 'docs'], ['sed -i -f x docs/a.md', 'docs'],
  ['sed -i --file x docs/a.md', 'docs'], ['truncate -cr out.txt docs/a.md', 'docs']];

const run = (command, repo, readings = [false]) => shellWrites(command, { readings, cwd: repo.dir, root: repo.dir, paths: PROTECTED });
const asked = (client, repo, command, path, extra) => assert.match(reason(client, before(client, repo, command, extra), command), MESSAGE(path), command);

test('a protected path behind an option that follows the first operand is written', (t) => {
  const repo = project(t);
  for (const [command, path] of LATE) assert.equal(run(command, repo), path, command);
});

test('a protected path behind a parameter the cmdlet does not know, whose value spells one it knows, is written', (t) => {
  const repo = project(t);
  for (const readings of [[true], [false]]) {
    for (const [command, path] of POWERSHELL_LATE) assert.equal(run(command, repo, readings), path, `${readings}: ${command}`);
  }
});

test('the value of a long or grouped option, and of -Target, is no write', (t) => {
  const repo = project(t);
  for (const command of READS) assert.equal(run(command, repo), null, command);
  for (const command of POWERSHELL_READS) assert.equal(run(command, repo, [true]), null, `PowerShell: ${command}`);
});

test('the destination is still written when an option, a value that starts with a dash, or -Target comes before it', (t) => {
  const repo = project(t);
  for (const [command, path] of POSIX_DESTINATIONS) assert.equal(run(command, repo), path, command);
  for (const [command, path] of POWERSHELL_DESTINATIONS) assert.equal(run(command, repo, [true]), path, `PowerShell: ${command}`);
});

for (const client of ['claude', 'codex']) {
  // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
  test(`${client}: the protected-paths hook stops a protected path behind an option that follows the first operand`, (t) => {
    const repo = project(t);
    for (const [command, path] of [...LATE, ...POWERSHELL_LATE]) asked(client, repo, command, path);
  });

  test(`${client}: the protected-paths hook lets a protected path through as the value of a long or grouped option`, (t) => {
    const repo = project(t);
    for (const command of READS) silent(before(client, repo, command), command);
  });

  test(`${client}: the protected-paths hook keeps stopping a protected destination behind an option and its value`, (t) => {
    const repo = project(t);
    for (const [command, path] of POSIX_DESTINATIONS) asked(client, repo, command, path);
  });
}

test('claude: the PowerShell tool stops a protected path behind a parameter the cmdlet does not know and keeps stopping a destination', (t) => {
  const repo = project(t);
  for (const [command, path] of [...POWERSHELL_LATE, ...POWERSHELL_DESTINATIONS]) asked('claude', repo, command, path, { tool_name: 'PowerShell' });
});

test('claude: the PowerShell tool lets a protected path through as the value of -Target, -Value, and the options before it', (t) => {
  const repo = project(t);
  for (const command of POWERSHELL_READS) silent(before('claude', repo, command, { tool_name: 'PowerShell' }), `PowerShell: ${command}`);
});

test('claude: the PowerShell and Monitor tools stop a protected path behind an option that follows the first operand', (t) => {
  const repo = project(t);
  for (const tool_name of ['PowerShell', 'Monitor']) {
    for (const [command, path] of LATE.slice(0, 3)) asked('claude', repo, command, path, { tool_name });
  }
});
