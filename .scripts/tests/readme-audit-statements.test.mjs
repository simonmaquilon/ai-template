// What template documents say after a pre-release audit corrected them: which file pins the version run-pinned and the CI
// tests use, what run-pinned does without .docs/stack.md, that no rule makes the session detect a verifier's edits, what the
// adoption guide tells to stage, extract, merge, and keep exempt, and that an unreadable command includes one over the load cap.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { isBulk } from '../bulk-staging.mjs';
import { ADOPTION } from '../template-files.mjs';
import { ROOT } from './support.mjs';

const read = (...path) => readFileSync(join(ROOT, ...path), 'utf8');
const guide = read(ADOPTION);

// The lines of one numbered step of a section of the adoption guide, up to the next step or section.
function step(section, number) {
  const all = guide.split('\n');
  const start = all.findIndex((line, at) => at > all.indexOf(`## ${section}`) && line.startsWith(`${number}. `));
  assert.ok(all.includes(`## ${section}`) && start > 0, `step ${number} of «${section}»`);
  const end = all.findIndex((line, at) => at > start && (line.startsWith(`${number + 1}. `) || line.startsWith('## ')));
  return all.slice(start, end).join('\n');
}
const EXISTING = 'Adoptar la plantilla en un proyecto existente';

test('the documents say that the stack hook and run-pinned read tool-versions.json, that the CI tests run the registered versions, and that no rule makes the session detect the verifier edits', () => {
  const adoption = read('.readme', '96-template-adoption.md');
  const ci = read('.readme', '94-template-ci.md');
  assert.ok(adoption.includes('solo ejecuta los paquetes que registra `.agents/tool-versions.json`'));
  assert.ok(!adoption.includes('`run-pinned.mjs` falla'));
  assert.ok(ci.includes('la versión que registra `.agents/tool-versions.json`'));
  assert.ok(!ci.includes('en la versión que fija `.docs/stack.md`'));
  const subagents = read('.readme', '97-agent-subagents.md');
  assert.ok(subagents.includes('Ninguna regla manda a la sesión detectarlo.'));
  assert.ok(!subagents.includes('git status --short'));
  assert.ok(!subagents.includes('lo detecta'));
  assert.ok(!subagents.includes('La sesión lo detecta comparando'));
});

// Every git add or git stage the guide writes, in a code span or a code block, as the command an agent would copy.
function stagingCommands(text) {
  const fence = /^[ \t]*```[^\n]*\n([\s\S]*?)^[ \t]*```/gm;
  const blocks = [...text.matchAll(fence)].flatMap(([, body]) => body.replace(/\\\n\s*/g, ' ').split('\n'));
  const spans = [...text.replace(fence, '').matchAll(/`([^`\n]+)`/g)].map(([, span]) => span);
  return [...blocks, ...spans].map((line) => line.trim()).filter((line) => /\bgit\b.*\s(add|stage)\b/.test(line));
}

test('the adoption guide orders no staging that the bulk-staging detector rejects', () => {
  const commands = stagingCommands(guide);
  assert.ok(commands.length > 0, 'the guide still writes staging commands');
  // A span with only flags, such as git add -f, names the option: it is read with one explicit file, as is a <placeholder>.
  const concrete = (line) => line.replace(/<[^<>\s]+>/g, 'named.txt').replace(/^(git (?:add|stage)(?: -[\w-]+)*)$/, '$1 named.txt');
  assert.deepEqual(commands.filter((line) => isBulk(concrete(line), { readings: [false], cwd: ROOT })), []);
});

test('the last step of the adoption gives a way to stage many paths from an explicit list', () => {
  const commit = step(EXISTING, 9);
  assert.match(commit, /git add\b/, 'step 9 says how to stage');
  assert.match(commit, /--pathspec-from-file/);
  assert.doesNotMatch(commit, /--pathspec-from-file[= ]-(?![\w<-])/, 'a list read from input counts as bulk');
});

test('the adoption extracts outside the sandbox from the start', () => {
  const extraction = step('Empezar en una carpeta vacía', 3);
  assert.match(extraction.slice(0, extraction.indexOf('```')), /fuera del sandbox/i, 'said before the command');
  assert.doesNotMatch(extraction, /(cuando|si) el sandbox (bloque|nieg|denieg)/i);
});

test('the adoption merge step treats .npmrc as sealed and sends a kept one to the exceptions list', () => {
  const lines = step(EXISTING, 6).split('\n');
  const npmrc = lines.filter((line) => line.includes('`.npmrc`') && /sellad/i.test(line) && /excepci/i.test(line));
  assert.ok(npmrc.length > 0, 'no line of step 6 names `.npmrc` as sealed with the exceptions list');
});

test('each list of exemptions a derived project keeps names every entry of sandbox.excludedCommands', () => {
  const excluded = JSON.parse(read('.claude', 'settings.json')).sandbox.excludedCommands;
  // A launcher is named by its script; the read-only gh commands may be named as a group.
  const names = [...new Set(excluded.map((command) => /\.scripts\/([\w-]+\.mjs)/.exec(command)?.[1] ?? command.split(' ')[0]))];
  const missing = [[ADOPTION, 2], ['.agents/skills/start/SKILL.md', 1]].flatMap(([path, expected]) => {
    const lists = read(path).split('\n').map((line, at) => ({ line, at: at + 1 })).filter(({ line }) => !/^- \d+\.\d+\.\d+:/.test(line)
      && ['run-checks', 'browser.mjs', 'observe.mjs'].every((name) => line.includes(name)));
    assert.ok(lists.length >= expected, `${path} has ${lists.length} of its ${expected} lists`);
    return lists.flatMap(({ line, at }) => names.filter((name) => (name === 'gh' ? !/\bgh\b/.test(line) : !line.includes(name)))
      .map((name) => `${path}:${at} lacks ${name}`));
  });
  assert.deepEqual(missing, []);
});

test('the hooks document and the hook headers say that too many loaded scripts also make a command unreadable', () => {
  const hooks = read('.readme', '92-agent-hooks.md').split('\n');
  const silent = ['El hook de `git` lee', 'El hook de `git push` recorre', 'El hook de release'].filter((start) => {
    const paragraph = hooks.find((line) => line.startsWith(start));
    assert.ok(paragraph, `92 has the paragraph «${start}»`);
    return !/demasiad[oa]s (\S+ ){0,2}(scripts|cargas|archivos)/i.test(paragraph);
  });
  for (const name of ['check-bulk-staging', 'check-destructive-push', 'check-protected-paths', 'nul-redirect']) {
    const script = read('.scripts', `${name}.mjs`);
    const header = script.slice(0, script.indexOf('\nimport ')).replace(/^\/\/ ?/gm, '').replace(/\s+/g, ' ');
    if (!/too many (\w+ )?(scripts|files|loads)|more (\w+ )?(scripts|files) than|(load|script)[ -](cap|limit)/i.test(header)) silent.push(name);
  }
  assert.deepEqual(silent, []);
});
