import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { COMMON, FILES, PAIRS, base, copilotRepo, generator, onDisk, readRepo, text } from './copilot-agents-fixture.mjs';

// The body of all six agents comes from .agents/copilots/common.md alone (13-agent-tooling.md, the shared sources), and the generator keeps it that way:
// an edit to common.md reaches every agent, a tier source never holds a body, and a body that is missing or empty stops --write before it writes.
// Every test acts on a copy under .temp/, never on the repository's own .claude/ and .codex/.

test('editing common.md changes the instructions of the six agents and nothing else', (t) => {
  const repo = copilotRepo(t);
  const [from, to] = ['Stay within the permissions you have.', 'SENTINEL-BODY.'];
  const edited = readRepo(COMMON).replace(from, to);
  assert.notEqual(edited, readRepo(COMMON), 'common.md holds the text it replaces');
  repo.write(COMMON, edited);
  const stale = generator(repo, '--check');
  assert.equal(stale.status, 1, 'the six agents are out of date');
  for (const path of FILES) assert.ok(text(stale).includes(base(path)), `${path} is named`);
  assert.equal(generator(repo, '--write').status, 0);
  for (const path of FILES) {
    assert.ok(onDisk(repo, path).includes(to), `${path} has the new instructions`);
    assert.equal(onDisk(repo, path), readRepo(path).replace(from, to), `${path} differs only in its instructions`);
  }
  assert.equal(generator(repo, '--check').status, 0);
});

// A body kept in a tier source would be a second one beside common.md, so the generator rejects it for each tier, naming the source, before it writes an agent.
for (const pair of PAIRS) {
  test(`a ${pair.tier.toLowerCase()} tier source with an Instructions section makes --write and --check exit 1 and write nothing`, (t) => {
    const repo = copilotRepo(t);
    const source = `.agents/copilots/${pair.source}.md`;
    repo.write(source, `${readRepo(source).trimEnd()}\n\n## Instructions\n\nSENTINEL-BODY.\n`);
    for (const path of FILES) repo.write(path, 'stale\n');
    for (const mode of ['--write', '--check']) {
      const result = generator(repo, mode);
      assert.equal(result.status, 1, `${mode}: ${text(result)}`);
      assert.ok(text(result).includes(`${pair.source}.md`), `${mode} names the source`);
    }
    for (const path of FILES) assert.equal(onDisk(repo, path), 'stale\n', `${path} is untouched`);
  });
}

// common.md is validated as the body of a tier source was: it must exist and hold text.
const COMMONS = [['a missing', null], ['an empty', ''], ['a blank', ' \n\n  \n']];
for (const [what, content] of COMMONS) {
  test(`${what} common.md makes --write and --check exit 1, name it, and write nothing`, (t) => {
    const repo = copilotRepo(t);
    if (content === null) rmSync(join(repo.dir, COMMON), { force: true });
    else repo.write(COMMON, content);
    for (const path of FILES) repo.write(path, 'stale\n');
    for (const mode of ['--write', '--check']) {
      const result = generator(repo, mode);
      assert.equal(result.status, 1, `${mode}: ${text(result)}`);
      assert.ok(text(result).includes('common.md'), `${mode} names common.md`);
    }
    for (const path of FILES) assert.equal(onDisk(repo, path), 'stale\n', `${path} is untouched`);
  });
}
