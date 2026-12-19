import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { commit } from './template-manifest-fixture.mjs';
import { EXCEPTIONS, MARKER, derived, guard } from './template-seal-fixture.mjs';

// The decisions of the write guard for a call that names several paths: in a shell command the first control path, which
// pauses or narrows the seal, decides; in a patch a sealed file does, before a control path; each in the order of the call,
// whatever the seal asks git on the way.
const CI = ['.github/workflows/template-checks.yml', '.readme/94-template-ci.md'];
const CONTROL = [MARKER, EXCEPTIONS, ...CI];
const SEALED = ['AGENTS.md', '.agents/instructions/02-change-workflow.md'];
const UNREADABLE = 'a'.repeat(300);
const files = (count) => Array.from({ length: count }, (_, i) => `out/file${i}.txt`);
const OTHERS = files(10);
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const patch = (paths) => ({ tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n${paths.map((path) => `*** Add File: ${path}\n+x`).join('\n')}\n*** End Patch\n` } });
const write = (path) => ({ tool_name: 'Write', tool_input: { file_path: path, content: 'x' } });
const escaped = (path) => path.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const controls = (path) => new RegExp(`^01-meta-guidelines\\.md: "${escaped(path)}" pauses, narrows, or turns off the template seal`);
const sealed = (path) => new RegExp(`^01-meta-guidelines\\.md: "${escaped(path)}" is a sealed template file`);

// Claude Code asks and Codex denies, in both cases naming this control path.
function assertControl(repo, command, path, label) {
  const [decision, reason] = guard(repo, 'claude', bash(command)) ?? [];
  assert.equal(decision, 'ask', label);
  assert.match(reason, controls(path), label);
  const [denied, why] = guard(repo, 'codex', bash(command)) ?? [];
  assert.equal(denied, 'deny', label);
  assert.match(why, controls(path), label);
}

test('a shell command that creates a control path among ten others asks in Claude Code and is denied in Codex, wherever the path stands', (t) => {
  const repo = derived(t);
  for (const path of CONTROL) {
    assertControl(repo, `touch ${[...OTHERS, path].join(' ')}`, path, `last: ${path}`);
    assertControl(repo, `touch ${[path, ...OTHERS].join(' ')}`, path, `first: ${path}`);
    assertControl(repo, `cp ${OTHERS.join(' ')} ${path}`, path, `destination: ${path}`);
    assertControl(repo, `cp /dev/null ${SEALED[0]} && echo x > ${SEALED[1]} && touch ${[...OTHERS, path].join(' ')}`, path, `after sealed files: ${path}`);
  }
});

test('a shell command that names several control paths reports the first one it names', (t) => {
  const repo = derived(t);
  assertControl(repo, `touch ${MARKER} ${EXCEPTIONS} ${CI[0]}`, MARKER, 'marker first');
  assertControl(repo, `touch ${CI[1]} ${OTHERS.join(' ')} ${EXCEPTIONS} ${MARKER}`, CI[1], 'CI file first');
  assertControl(repo, `echo x > ${EXCEPTIONS} && touch ${OTHERS.join(' ')} ${MARKER}`, EXCEPTIONS, 'exceptions list first');
});

test('a shell command that creates only sealed or ordinary paths gets no opinion, many or few', (t) => {
  const repo = derived(t);
  const commands = [`touch ${OTHERS.join(' ')}`, `touch ${[...SEALED, ...OTHERS].join(' ')}`, `cp ${OTHERS.join(' ')} ${SEALED[0]}`, 'echo x > .agents/template-manifest.json',
    `mv ${OTHERS.join(' ')} .temp/`];
  for (const command of commands) for (const client of ['claude', 'codex']) assert.equal(guard(repo, client, bash(command)), null, `${client}: ${command}`);
});

test('a path the guard cannot resolve is left out of a shell command and does not hide the control path before or after it', (t) => {
  const repo = derived(t);
  assertControl(repo, `touch ${[UNREADABLE, ...OTHERS, MARKER].join(' ')}`, MARKER, 'unreadable first');
  assertControl(repo, `touch ${[MARKER, ...OTHERS, UNREADABLE].join(' ')}`, MARKER, 'unreadable last');
  assertControl(repo, `touch ${files(5).join(' ')} ${UNREADABLE} ${files(5).join(' ')} ${EXCEPTIONS}`, EXCEPTIONS, 'unreadable in the middle');
  for (const client of ['claude', 'codex']) assert.equal(guard(repo, client, bash(`touch ${[UNREADABLE, ...files(5)].join(' ')}`)), null, `${client}: no control path`);
});

test('a patch that adds a sealed file among others is denied in Codex, naming the first sealed file, ahead of a control path', (t) => {
  const repo = derived(t);
  for (const [paths, first] of [[[...OTHERS, SEALED[0]], SEALED[0]], [[SEALED[0], ...OTHERS], SEALED[0]], [[...files(5), SEALED[1], ...files(5), SEALED[0]], SEALED[1]],
    [[MARKER, ...OTHERS, SEALED[0]], SEALED[0]], [[SEALED[0], EXCEPTIONS, ...OTHERS], SEALED[0]], [[...OTHERS, CI[0], SEALED[1], MARKER], SEALED[1]]]) {
    const [decision, reason] = guard(repo, 'codex', patch(paths)) ?? [];
    assert.equal(decision, 'deny', paths.join(' '));
    assert.match(reason, sealed(first), paths.join(' '));
  }
});

test('a patch that adds a control path among others, and no sealed file, is denied in Codex, naming the first control path', (t) => {
  const repo = derived(t);
  for (const [paths, first] of [[[...OTHERS, MARKER], MARKER], [[EXCEPTIONS, ...OTHERS], EXCEPTIONS], [[...files(5), CI[1], ...files(5), MARKER], CI[1]],
    [[...OTHERS, MARKER, EXCEPTIONS, CI[0]], MARKER]]) {
    const [decision, reason] = guard(repo, 'codex', patch(paths)) ?? [];
    assert.equal(decision, 'deny', paths.join(' '));
    assert.match(reason, controls(first), paths.join(' '));
  }
  assert.equal(guard(repo, 'codex', patch(OTHERS)), null);
});

test('a patch judges sealed files by the exceptions list and the adoption marker, whatever else it names', (t) => {
  const repo = derived(t);
  repo.write(EXCEPTIONS, JSON.stringify({ [SEALED[0]]: 'Routes .agents/instructions/20-own.md' }));
  assert.equal(guard(repo, 'codex', patch([...OTHERS, SEALED[0]])), null, 'an excepted file');
  assert.match(guard(repo, 'codex', patch([SEALED[0], ...OTHERS, SEALED[1]]))?.[1], sealed(SEALED[1]), 'the file that is not excepted');
  repo.write(MARKER, '2026-11-12T10:00:00Z\n');
  assert.equal(guard(repo, 'codex', patch([SEALED[1], ...OTHERS, EXCEPTIONS, SEALED[0]])), null, 'during an adoption Codex may write the files that pause the seal');
  assert.equal(guard(repo, 'claude', bash(`touch ${OTHERS.join(' ')} ${EXCEPTIONS}`))?.[0], 'ask', 'during an adoption Claude Code still asks');
});

test('a path the guard cannot resolve fails a file tool call, which asks in Claude Code and stays silent in Codex', (t) => {
  const repo = derived(t);
  // A NUL byte is no path on any system, where a name of 300 letters is too long on POSIX and only a missing file on Windows.
  const unresolvable = 'a\0b';
  const [decision, reason] = guard(repo, 'claude', write(join(repo.dir, unresolvable))) ?? [];
  assert.equal(decision, 'ask');
  assert.match(reason, /could not tell where this write lands/);
  assert.equal(guard(repo, 'codex', patch([SEALED[0], ...files(5), unresolvable])), null);
});

test('a repository the seal does not guard gets no opinion about several paths, control paths included', (t) => {
  const bare = derived(t);
  bare.git('rm', '-q', '--cached', '--', '.agents/template-manifest.json');
  bare.git('commit', '-q', '-m', 'manifest left unstaged');
  const copy = derived(t);
  copy.write('.readme/94-template-ci.md', 'only validates the template\n');
  commit(copy);
  for (const repo of [bare, copy]) {
    for (const client of ['claude', 'codex']) assert.equal(guard(repo, client, bash(`touch ${[...OTHERS, MARKER].join(' ')}`)), null, client);
    assert.equal(guard(repo, 'codex', patch([SEALED[0], ...OTHERS, MARKER, EXCEPTIONS])), null);
  }
});
