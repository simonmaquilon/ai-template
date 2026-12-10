import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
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
  assert.deepEqual(agents, ['copilot-haiku.md', 'copilot-opus.md', 'copilot-sonnet.md']);
});

for (const name of agents) {
  test(`${name} cannot launch subagents`, () => {
    const tools = frontmatter(name).disallowedTools?.split(',').map((tool) => tool.trim());
    assert.ok(tools?.includes('Agent'), `${name} declares disallowedTools: Agent`);
  });
}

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
