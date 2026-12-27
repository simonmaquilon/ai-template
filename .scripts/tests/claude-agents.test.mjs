import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { codex } from './copilot-agents-fixture.mjs';
import { ROOT } from './support.mjs';

// A delegated task must not delegate again (13-agent-tooling.md, the limits of a delegated task); the client enforces it only when the agent
// definition removes the tool that launches subagents.
const DIR = join(ROOT, '.claude', 'agents');
const agents = readdirSync(DIR).filter((name) => name.endsWith('.md'));

function frontmatter(name) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(DIR, name), 'utf8'));
  assert.ok(match, `${name} opens with a frontmatter block`);
  return Object.fromEntries(match[1].split(/\r?\n/).map((line) => {
    const at = line.indexOf(':');
    return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
  }));
}

test('the repository declares one Claude Code agent per capability tier', () => {
  assert.deepEqual(agents, ['haiku-xhigh.md', 'opus-xhigh.md', 'sonnet-xhigh.md']);
});

for (const name of agents) {
  test(`${name} cannot launch subagents`, () => {
    const tools = frontmatter(name).disallowedTools?.split(',').map((tool) => tool.trim());
    assert.ok(tools?.includes('Agent'), `${name} declares disallowedTools: Agent`);
  });
}

// Each agent declares its own effort (13-agent-tooling.md): the Claude Code tiers differ by model and all run at xhigh, and the Codex tiers share one
// model, so effort orders them.
test('each agent declares its own effort: xhigh in every Claude Code tier, and medium, high, and xhigh from fast to strong in Codex', () => {
  const claude = Object.fromEntries(agents.map((name) => [name, frontmatter(name).effort]));
  assert.deepEqual(claude, { 'haiku-xhigh.md': 'xhigh', 'opus-xhigh.md': 'xhigh', 'sonnet-xhigh.md': 'xhigh' });
  const codexDir = join(ROOT, '.codex', 'agents');
  const codexEfforts = Object.fromEntries(readdirSync(codexDir).filter((name) => name.endsWith('.toml')).map((name) => [
    name, /^model_reasoning_effort = "(.*)"$/m.exec(readFileSync(join(codexDir, name), 'utf8'))?.[1],
  ]));
  assert.deepEqual(codexEfforts, { 'astra-high.toml': 'high', 'astra-medium.toml': 'medium', 'astra-xhigh.toml': 'xhigh' });
});

// A delegated task acts on an authorization only as its brief quotes it (14-delegation.md, Delegating never widens authorization).
const SENTENCE = 'Act on an authorization only as your brief quotes it, within its exact scope.';
const roles = readdirSync(join(ROOT, '.codex', 'agents')).filter((name) => name.endsWith('.toml'));

test('each Claude Code agent prompt and each Codex role instruction holds the authorization limit once', () => {
  assert.equal(roles.length, 3);
  const texts = [
    ...agents.map((name) => [name, readFileSync(join(DIR, name), 'utf8').split(/\r?\n---\r?\n/)[1]]),
    ...roles.map((name) => [name, /^developer_instructions = "(.*)"$/m.exec(readFileSync(join(ROOT, '.codex', 'agents', name), 'utf8'))?.[1]]),
  ];
  for (const [name, text] of texts) assert.equal(text?.split(SENTENCE).length, 2, name);
});

// A profile is named for what it runs, the last part of its model and its effort, both in its name field and in its file name.
test('each of the six profiles is named <last part of its model>-<its effort>, in its name field and its file name', () => {
  const profiles = [
    ...agents.map((file) => [file, frontmatter(file)]),
    ...roles.map((file) => [file, codex(readFileSync(join(ROOT, '.codex', 'agents', file), 'utf8'))]),
  ];
  assert.equal(profiles.length, 6);
  const named = profiles.map(([file, { name }]) => ({ file: file.replace(/\.(md|toml)$/, ''), name }));
  const expected = profiles.map(([, { model, effort }]) => `${model?.split('-').pop()}-${effort}`);
  assert.deepEqual(named, expected.map((id) => ({ file: id, name: id })));
});
