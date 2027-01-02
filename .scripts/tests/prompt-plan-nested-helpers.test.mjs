// A nested clone in part can name as its remote a transport helper that git runs as an alias of that repository, which
// no fixed list of allowed protocols keeps from starting, and a git before 2.44 fetches despite GIT_NO_LAZY_FETCH. So
// neither reading the state nor the records start it, with such a git.

import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { planned } from './prompt-plan-evidence-fixture.mjs';
import { TRANSPORTS, embed, lose, olderGit, partialClone, partialNested, transport } from './prompt-plan-nested-fixture.mjs';
import { ok } from './prompt-plan-written-types-fixture.mjs';
import { WINDOWS, patchPlan, startRepo } from './support.mjs';

const skip = WINDOWS && 'the older git is a POSIX script';
const LACKING = /lacks an object that reading its state needs/;

for (const [what, named] of Object.entries(TRANSPORTS)) {
  test(`prompt-plan nested helpers: reading the state starts no alias that ${what} names`, { skip }, async (t) => {
    olderGit(t);
    let nested;
    let helper;
    const { repo, plan } = planned(t, (made) => {
      nested = partialNested(made);
      helper = transport(made, named);
      for (const [key, value] of Object.entries(helper.settings)) nested.run('config', key, value);
    });
    nested.lose('deep');
    const { inputProblem } = await import(pathToFileURL(join(plan, 'check', 'state.mjs')).href);
    const problem = inputProblem(plan, repo.dir);
    assert.equal(helper.alias.ran(), false, `reading the state let git start the alias: ${problem}`);
    assert.match(problem, LACKING);
    repo.git('-C', 'nested', 'ls-files', '--stage');
    assert.equal(helper.alias.ran(), true, 'plain git starts no alias here, so the test proves nothing');
  });

  test(`prompt-plan nested helpers: neither record starts an alias that ${what} names`, { skip }, (t) => {
    olderGit(t);
    const repo = startRepo(t);
    embed(repo, 'vendor/lib');
    const { alias, settings } = transport(repo, named);
    partialClone(repo, 'vendor/lib', settings);
    lose(repo, 'vendor/lib');
    const { patch } = patchPlan(repo, ['01']);
    for (const phase of ['before', 'after']) {
      if (phase === 'after') repo.write('kept.txt', 'after\n');
      const result = patch('record', '01', phase);
      assert.equal(alias.ran(), false, `record ${phase} let git start the alias: ${result.stderr}`);
      ok(result);
    }
    repo.git('-C', 'vendor/lib', 'status');
    assert.equal(alias.ran(), true, 'plain git starts no alias here, so the test proves nothing');
  });
}
