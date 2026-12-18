import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason, silent } from './protected-paths-fixture.mjs';

// The value of an option is read, never written: a word that starts with a dash, as -1 hour or -r, is still the value of
// the option before it and hides the operand after it, and a value that names a protected path is no write, while the
// destination beside it is one. out.txt is a file nobody protects.
const MESSAGE = (path) => new RegExp(`^AGENTS\\.md: this command writes ${JSON.stringify(path).replaceAll('.', '\\.')}, which the project protects `
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

// The operand after a touch option whose value starts with a dash is written, as it is after any other value.
const DASHED = [["touch -d '-1 hour' .scripts/a.mjs", '.scripts'], ['touch --date -1year .codex/x', '.codex'], ["touch -d '-5 second' docs/b.md", 'docs'],
  ['touch -r -r docs/b.md', 'docs'], ['touch --reference -r docs/b.md', 'docs'], ["touch -ad '-1 hour' config/new.json", 'config'],
  ["sudo touch -d '-1 hour' .scripts/a.mjs", '.scripts']];
// A protected path as the value of an option, which these commands read, and the free file they write.
const VALUES = ['truncate -r docs/a.md out.txt', 'truncate --reference docs/a.md out.txt', 'chmod --reference docs/a.md out.txt', 'chown --reference docs/a.md out.txt',
  'chgrp --reference docs/a.md out.txt', 'sed -i -f docs/a.md out.txt'];
const POWERSHELL_VALUES = ['Set-Content -Path out.txt -Value docs/a.md', 'Add-Content -Path out.txt -Value docs/a.md', 'New-Item -Path out.txt -Value docs/a.md',
  'Out-File -FilePath out.txt -InputObject docs/a.md', 'set-content -path out.txt -value docs/a.md', 'sc -Path out.txt -Value docs/a.md'];
// The value glued after an equals sign is skipped today, because every word that starts with a dash is, and touch reads both its values.
const ATTACHED = ['truncate --reference=docs/a.md out.txt', 'chmod --reference=docs/a.md out.txt', 'chown --reference=docs/a.md out.txt',
  'chgrp --reference=docs/a.md out.txt', "touch -d '-1 hour' -r docs/a.md out.txt"];
// The protected path is the destination, whatever value the option before it takes.
const DESTINATIONS = [['truncate -r out.txt docs/a.md', 'docs'], ['truncate --reference out.txt docs/a.md', 'docs'], ['truncate -s 0 docs/a.md', 'docs'],
  ['chmod --reference=out.txt docs/a.md', 'docs'], ['chmod --reference out.txt config/a.json', 'config'], ['chown --reference out.txt docs/a.md', 'docs'],
  ['chgrp --reference=out.txt docs/a.md', 'docs'], ['sed -i -f out.txt docs/a.md', 'docs'], ["touch -d '-1 hour' -- docs/b.md", 'docs']];
const POWERSHELL_DESTINATIONS = [['Set-Content -Path docs/a.md -Value out.txt', 'docs'], ['Add-Content -Path docs/a.md -Value out.txt', 'docs'],
  ['New-Item -Path docs/a.md -Value out.txt', 'docs'], ['Out-File -FilePath docs/a.md -InputObject out.txt', 'docs'], ['Set-Content -Value out.txt docs/a.md', 'docs'],
  ['Set-Content docs/a.md out.txt', 'docs']];

const run = (command, repo, readings = [false]) => shellWrites(command, { readings, cwd: repo.dir, root: repo.dir, paths: PROTECTED });

test('the operand after a touch option whose value starts with a dash is still written', (t) => {
  const repo = project(t);
  for (const readings of [[false], [true]]) {
    for (const [command, path] of DASHED) assert.equal(run(command, repo, readings), path, `${readings}: ${command}`);
  }
});

test('a protected path as the value of an option that truncate, chmod, chown, chgrp, or sed reads is no write', (t) => {
  const repo = project(t);
  for (const command of VALUES) assert.equal(run(command, repo), null, command);
});

test('a protected path as the value of an option that a PowerShell cmdlet writes into another file is no write', (t) => {
  const repo = project(t);
  for (const command of POWERSHELL_VALUES) assert.equal(run(command, repo, [true]), null, `PowerShell: ${command}`);
});

test('a glued reference, and the two values of touch, are no write', (t) => {
  const repo = project(t);
  for (const command of ATTACHED) assert.equal(run(command, repo), null, command);
});

test('the destination is still written when the option before it takes a value', (t) => {
  const repo = project(t);
  for (const [command, path] of DESTINATIONS) assert.equal(run(command, repo), path, command);
  for (const [command, path] of POWERSHELL_DESTINATIONS) assert.equal(run(command, repo, [true]), path, `PowerShell: ${command}`);
});

for (const client of ['claude', 'codex']) {
  // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
  test(`${client}: the protected-paths hook stops the operand after a touch option whose value starts with a dash`, (t) => {
    const repo = project(t);
    for (const [command, path] of DASHED) assert.match(reason(client, before(client, repo, command), command), MESSAGE(path), command);
  });

  test(`${client}: the protected-paths hook lets a protected path through as the value of an option`, (t) => {
    const repo = project(t);
    for (const command of [...VALUES, ...ATTACHED]) silent(before(client, repo, command), command);
  });

  test(`${client}: the protected-paths hook keeps stopping a protected destination whose option takes a value`, (t) => {
    const repo = project(t);
    for (const [command, path] of DESTINATIONS) assert.match(reason(client, before(client, repo, command), command), MESSAGE(path), command);
  });
}

test('claude: the PowerShell tool lets a protected path through as the value of a cmdlet option', (t) => {
  const repo = project(t);
  for (const command of POWERSHELL_VALUES) silent(before('claude', repo, command, { tool_name: 'PowerShell' }), `PowerShell: ${command}`);
});

test('claude: the PowerShell tool keeps stopping a protected destination whose cmdlet option takes a value', (t) => {
  const repo = project(t);
  for (const [command, path] of POWERSHELL_DESTINATIONS) {
    assert.match(reason('claude', before('claude', repo, command, { tool_name: 'PowerShell' }), command), MESSAGE(path), `PowerShell: ${command}`);
  }
});

test('claude: the PowerShell tool stops the operand after a touch option whose value starts with a dash', (t) => {
  const repo = project(t);
  for (const [command, path] of DASHED.slice(0, 4)) {
    assert.match(reason('claude', before('claude', repo, command, { tool_name: 'PowerShell' }), command), MESSAGE(path), `PowerShell: ${command}`);
  }
});
