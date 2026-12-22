import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { FILES, PAIRS, SOURCES, copilotRepo, generator, onDisk, readRepo, text } from './copilot-agents-fixture.mjs';
import { ROOT, run } from './support.mjs';

// The generator keeps the six agents equal to what the sources under .agents/copilots/ give (.scripts/copilot-agents.mjs): --check reports and --write fixes.
// Every test that writes acts on a copy under .temp/, never on the repository's own .claude/ and .codex/.

test('--check passes on the repository: the six agents are what the sources generate', () => {
  const result = run(process.execPath, [join(ROOT, '.scripts', 'copilot-agents.mjs'), '--check'], { cwd: ROOT });
  assert.equal(result.status, 0, text(result));
});

test('--check passes on a copy of the repository', (t) => { assert.equal(generator(copilotRepo(t), '--check').status, 0); });

test('--write rewrites the six agents from the sources and --check then passes, without touching the sources', (t) => {
  const repo = copilotRepo(t);
  for (const path of FILES) repo.write(path, 'stale\n');
  const result = generator(repo, '--write');
  assert.equal(result.status, 0, text(result));
  for (const path of FILES) assert.equal(onDisk(repo, path), readRepo(path), path);
  for (const path of SOURCES) assert.equal(onDisk(repo, path), readRepo(path), path);
  assert.equal(generator(repo, '--check').status, 0);
});

// One edit to the description of a tier reaches both clients of that tier and no other agent, and never their instructions, which come from common.md.
test('editing the source of a tier changes the description of its two agents and nothing else', (t) => {
  const repo = copilotRepo(t);
  const source = '.agents/copilots/strong.md';
  const [from, to] = ['open trust-boundary security decisions', 'SENTINEL-DESCRIPTION'];
  const edited = readRepo(source).replace(from, to);
  assert.notEqual(edited, readRepo(source), 'the source holds the text it replaces');
  repo.write(source, edited);
  assert.equal(generator(repo, '--check').status, 1, 'the strong agents are out of date');
  assert.equal(generator(repo, '--write').status, 0);
  const strong = PAIRS.find((pair) => pair.tier === 'Strong');
  for (const agent of [strong.claude, strong.codex]) assert.equal(onDisk(repo, agent.file), readRepo(agent.file).replace(from, to), `${agent.file} differs only in its description`);
  const others = FILES.filter((path) => path !== strong.claude.file && path !== strong.codex.file);
  for (const path of others) assert.equal(onDisk(repo, path), readRepo(path), `${path} is unchanged`);
});

// The description and each header value are written on one line of an agent, so a text that a client reads as a line break or as a key must stop
// --write before it writes any agent.
const REFUSED = [
  ['a description holding a lone carriage return', 'such as creating', 'such as\rcreating'],
  ['a description holding a colon followed by a space', 'such as creating', 'such as: creating'],
  ['a label holding a next-line control character', '- label: Haiku', '- label: Hai\x85ku'],
  ['an effort holding a line separator', '- effort: xhigh', '- effort: x\u2028high'],
];
for (const [what, from, to] of REFUSED) {
  test(`${what} makes --write exit 1 and write nothing`, (t) => {
    const repo = copilotRepo(t);
    const source = '.agents/copilots/fast.md';
    const edited = readRepo(source).replace(from, to);
    assert.notEqual(edited, readRepo(source), 'the source holds the text it replaces');
    repo.write(source, edited);
    for (const path of FILES) repo.write(path, 'stale\n');
    const result = generator(repo, '--write');
    assert.equal(result.status, 1, text(result));
    assert.ok(text(result).includes('fast.md'), 'the source is named');
    for (const path of FILES) assert.equal(onDisk(repo, path), 'stale\n', `${path} is untouched`);
  });
}

// A generator that other scripts import must do nothing until it is asked to: no write, no output, no exit.
function importing(repo, ...argv) {
  const url = pathToFileURL(join(repo.dir, '.scripts', 'copilot-agents.mjs')).href;
  const code = `const m = await import(${JSON.stringify(url)}); const r = m.render(); console.log(typeof m.render, r.size);`;
  return run(process.execPath, ['--input-type=module', '-e', code, '--', ...argv], { cwd: repo.dir });
}

test('importing the generator, even with --write or --check in the arguments, and calling render() write nothing and print nothing', (t) => {
  const repo = copilotRepo(t);
  repo.write(FILES[0], 'stale\n');
  for (const argv of [[], ['--write'], ['--check']]) {
    const result = importing(repo, ...argv);
    assert.equal(result.status, 0, text(result));
    assert.equal(result.stdout.trim(), 'function 6');
    assert.equal(result.stderr, '');
    assert.equal(readFileSync(join(repo.dir, FILES[0]), 'utf8'), 'stale\n', `the agent is untouched with ${argv.join(' ') || 'no argument'}`);
  }
});
