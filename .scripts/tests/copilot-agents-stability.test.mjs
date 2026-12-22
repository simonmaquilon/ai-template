import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { FILES, age, copilotRepo, generator, readRepo, stamp, text } from './copilot-agents-fixture.mjs';

// The generator writes only what differs (.scripts/copilot-agents.mjs): a second --write leaves every agent as it was, and --check only reports.
// A write of the same bytes still moves the modification time, so each file is dated long ago before the run, and nothing is restored before the assertions.
// Every test acts on a copy under .temp/, never on the repository's own .claude/ and .codex/.

test('a second --write leaves the content, the inode and the modification time of all six agents as they were', (t) => {
  const repo = copilotRepo(t);
  for (const path of FILES) repo.write(path, 'stale\n');
  assert.equal(generator(repo, '--write').status, 0);
  age(repo, FILES);
  const before = new Map(FILES.map((path) => [path, stamp(repo, path)]));
  const again = generator(repo, '--write');
  assert.equal(again.status, 0, text(again));
  for (const path of FILES) {
    assert.equal(before.get(path).text, readRepo(path), `${path} holds what the sources generate`);
    assert.deepEqual(stamp(repo, path), before.get(path), `${path} is untouched by the second write`);
  }
});

test('--check names exactly the altered .md, the altered .toml and the missing agent, and writes none of the six files', (t) => {
  const repo = copilotRepo(t);
  const [claudeFile, codexFile, missing] = ['.claude/agents/copilot-opus.md', '.codex/agents/copilot-sol.toml', '.codex/agents/copilot-terra.toml'];
  const claudeText = readRepo(claudeFile).replace(/^description: /m, 'description: stale ');
  const codexText = readRepo(codexFile).replace('description = "', 'description = "stale ');
  assert.notEqual(claudeText, readRepo(claudeFile), 'the Claude Code agent holds the line it alters');
  assert.notEqual(codexText, readRepo(codexFile), 'the Codex role holds the line it alters');
  repo.write(claudeFile, claudeText);
  repo.write(codexFile, codexText);
  rmSync(join(repo.dir, missing));
  const present = FILES.filter((path) => path !== missing);
  age(repo, present);
  const before = new Map(present.map((path) => [path, stamp(repo, path)]));
  const result = generator(repo, '--check');
  assert.equal(result.status, 1, text(result));
  const named = text(result).split(/\r?\n/).filter((line) => FILES.includes(line));
  assert.deepEqual(named.sort(), [claudeFile, codexFile, missing].sort(), 'it names the three paths and no other');
  assert.equal(before.get(claudeFile).text, claudeText, 'the altered Claude Code agent holds its altered bytes');
  assert.equal(before.get(codexFile).text, codexText, 'the altered Codex role holds its altered bytes');
  for (const path of present) assert.deepEqual(stamp(repo, path), before.get(path), `${path} is untouched by --check`);
  assert.ok(!existsSync(join(repo.dir, missing)), 'the missing agent is still missing');
});
