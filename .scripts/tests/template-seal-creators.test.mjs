import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { MARKER, derived, guard } from './template-seal-fixture.mjs';
import { WINDOWS, runClientHook } from './support.mjs';
import { scopeHook } from './write-scope-fixture.mjs';

const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const escaped = (path) => path.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// A command that writes a path the seal guards asks in Claude Code and is denied in Codex, naming that path, whatever
// else the command touches; `.temp` exists, as it does where the hooks keep their state.
function guarded(t, command, path = MARKER) {
  const repo = derived(t);
  mkdirSync(join(repo.dir, '.temp'), { recursive: true });
  const [decision, reason] = guard(repo, 'claude', bash(command)) ?? [];
  assert.equal(decision, 'ask', command);
  assert.match(reason, new RegExp(`^01-meta-guidelines\\.md: "${escaped(path)}" pauses, narrows, or turns off the template seal`), command);
  assert.equal(guard(repo, 'codex', bash(command))?.[0], 'deny', command);
}

const INTO_FOLDER = [
  'cp -t .temp template-adoption', 'mv template-adoption .temp/', 'install template-adoption .temp', 'ln -s ../template-adoption .temp',
];
for (const command of INTO_FOLDER) {
  test(`"${command}" creating the marker in a folder asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

for (const command of ['cp /dev/null AGENTS.md && touch .temp/template-adoption', 'touch AGENTS.md .temp/template-adoption']) {
  test(`"${command}" creating the marker beside a sealed file asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

test('a command that names a path the guard cannot resolve still asks in Claude Code and is denied in Codex for the marker it creates', (t) => {
  guarded(t, `touch ${'a'.repeat(300)} .temp/template-adoption`);
});

for (const path of ['.github/workflows/template-checks.yml', '.readme/94-template-ci.md']) {
  test(`touch of the template CI file ${path} asks in Claude Code and is denied in Codex, as a file tool's write does`, (t) => guarded(t, `touch ${path}`, path));
}

// An option value that starts with a dash, as in -d '-1 hour' or -r -r, is the value of its option and hides the marker after it.
for (const command of ["touch -d '-1 hour' .temp/template-adoption", 'touch --date -1year .temp/template-adoption', "touch -d '-5 second' .temp/template-adoption",
  'touch -r -r .temp/template-adoption']) {
  test(`"${command}" creating the marker behind a dash-leading option value asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// An option only counts before the first operand, as in BSD touch, so a -r or --reference after one is an operand and the
// marker behind it is created.
for (const command of ['touch out -r .temp/template-adoption', 'touch out --reference .temp/template-adoption', 'touch out -d .temp/template-adoption']) {
  test(`"${command}" creating the marker behind an option that follows the first operand asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// A lone dash is an operand, so the -r after it is one too and the marker behind it is created.
for (const command of ['touch - -r .temp/template-adoption', 'touch - --reference .temp/template-adoption']) {
  test(`"${command}" creating the marker behind a lone dash asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// cp and install read their destination as GNU does, with an option after it, and as BSD does, with the last word, and
// either reading's destination is created: the marker, or the file of its name in a folder, before an option and its value.
for (const command of ['cp a .temp/template-adoption -S .bak', 'install a .temp/template-adoption -m 644', 'cp template-adoption .temp -S .bak']) {
  test(`"${command}" creating the marker before an option and its value asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}
for (const command of ['cp a out -S .temp/template-adoption', 'install a out -m .temp/template-adoption']) {
  test(`"${command}" creating the marker as the last word still asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// As GNU reads cp and mv, -t names the folder they put their files in, glued to the letter or not, so the marker behind it
// is a source, and -T takes no value, so the word after it is an operand and the last operand is the destination, a flag
// behind it included. Codex on Windows starts the hook with --powershell, which adds the cmdlet reading of cp and mv, whose
// last operand is the destination unless -Dest or -Destination names it (an accepted limit, .readme/92-agent-hooks.md),
// so there it denies the cp and mv commands below.
for (const command of ['cp -t out .temp/template-adoption', 'mv -t out .temp/template-adoption', 'cp -tout .temp/template-adoption',
  'install -m 644 -t out .temp/template-adoption']) {
  test(`"${command}" naming the folder before the marker as its source does not create the marker as GNU and BSD read it and stays unguarded, except cp and mv under Codex on Windows`, (t) => {
    const repo = derived(t);
    for (const client of ['claude', 'codex']) {
      const decision = guard(repo, client, bash(command));
      if (client === 'codex' && WINDOWS && /^(cp|mv) /.test(command)) {
        assert.equal(decision?.[0], 'deny', `${client}: ${command}`);
        assert.match(decision[1], new RegExp(`^01-meta-guidelines\\.md: "${escaped(MARKER)}" pauses, narrows, or turns off the template seal`), command);
      } else assert.equal(decision, null, `${client}: ${command}`);
    }
  });
}
for (const command of ['mv a -T .temp/template-adoption -v', 'cp -T a .temp/template-adoption']) {
  test(`"${command}" creating the marker as the destination operand of -T asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// BSD and macOS end the options at the first operand, so a -t or --target-directory after one is a file and the last word,
// the folder .temp, is the destination, where the file of each operand's name, the marker, is created, whatever folder GNU reads.
for (const command of ['cp template-adoption -tfuera .temp', 'cp template-adoption -rtfuera .temp', 'mv template-adoption -tfuera .temp',
  'cp template-adoption -path .temp', 'cp template-adoption --target-directory=fuera .temp']) {
  test(`"${command}" creating the marker in the last word, behind a target option after the first operand, asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// -S takes no value in macOS cp, so the word after it is the first operand, the -t behind it is a file, and the folder .temp,
// the last word, is where the file named template-adoption, the marker, is created.
for (const command of ['cp -S template-adoption -tout .temp', 'cp -S template-adoption -t out .temp']) {
  test(`"${command}" creating the marker behind -S, which takes no value, asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// In macOS install, -D, -T, and -M take a value, and in a group they take the rest of the word, so the word after -Dm, -Tg, or
// -Mo is the first operand, the -t behind it is a file, and the folder .temp, the last word, is where template-adoption is created.
for (const command of ['install -Dm template-adoption -tout .temp', 'install -Tg template-adoption -tout .temp', 'install -Mo template-adoption -t out .temp']) {
  test(`"${command}" creating the marker behind a macOS install option that takes a value asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// BSD gives the -t word to the macOS install option before it when that option takes a value and has none yet, so the word
// after is the first operand, template-adoption, and the folder .temp, the last word, is where it is created.
for (const command of ['install -D -t template-adoption .temp', 'install -B -tout template-adoption .temp', 'install -m 644 -B -t template-adoption .temp']) {
  test(`"${command}" creating the marker behind an install option that has no value yet asks in Claude Code and is denied in Codex`, (t) => guarded(t, command));
}

// In PowerShell, cp and mv are the aliases of Copy-Item and Move-Item, whose parameters are whole words: -path is no group of
// flags such as -p -a -t h, and -Fo, which abbreviates -Force, takes no value, so the last operand or the -Destination is still
// the folder. Only Claude Code has the PowerShell tool.
for (const command of ['cp -path a .temp/template-adoption', 'mv -path a .temp/template-adoption', 'cp -Fo -Destination .temp template-adoption']) {
  test(`claude: PowerShell "${command}" creating the marker as a cmdlet reads its parameters asks`, (t) => {
    const repo = derived(t);
    mkdirSync(join(repo.dir, '.temp'), { recursive: true });
    const input = { cwd: repo.dir, hook_event_name: 'PreToolUse', tool_name: 'PowerShell', tool_input: { command } };
    const result = runClientHook('claude', scopeHook('claude', 'Bash|PowerShell'), repo, { input });
    assert.equal(result.status, 0, result.stderr);
    const { permissionDecision, permissionDecisionReason } = result.stdout === '' ? {} : JSON.parse(result.stdout).hookSpecificOutput;
    assert.equal(permissionDecision, 'ask', command);
    assert.match(permissionDecisionReason, new RegExp(`^01-meta-guidelines\\.md: "${escaped(MARKER)}" pauses, narrows, or turns off the template seal`), command);
  });
}

// A copy into another folder, a move out of the marker, and a touch that only reads it as a time reference create nothing.
for (const command of ['cp x .temp/otro/', 'mv .temp/template-adoption x', 'touch -r .temp/template-adoption x', "touch -d '-1 hour' -r .temp/template-adoption x",
  'cp .temp/template-adoption out -S .bak', 'install -m 644 .temp/template-adoption out', 'touch -r .temp/template-adoption -']) {
  test(`"${command}" does not create the marker and stays unguarded`, (t) => {
    const repo = derived(t);
    for (const client of ['claude', 'codex']) assert.equal(guard(repo, client, bash(command)), null, `${client}: ${command}`);
  });
}
