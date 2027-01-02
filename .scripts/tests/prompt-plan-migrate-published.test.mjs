// Every published copy of a helper migrates: a plan keeps the helpers of the version that created or last migrated it,
// so when a bundled helper changes, KNOWN of migrate.mjs must take the SHA-256 of the copy published until then.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT, run } from './support.mjs';
import { ALL, BUNDLE, setup, show } from './prompt-plan-migrate-fixture.mjs';

// 25.0.2, the last release before record.mjs changed, with the helpers every release since 9.1.1 shipped.
const V25_0_2 = '78d6406';
// Release tags without which a clone cannot tell which helpers were published: one per distinct set up to 25.0.3.
const BASELINE = ['6.2.0', '7.0.0', '7.0.1', '7.0.2', '9.1.1', '25.0.2', '25.0.3'];
// Each release with the helper the plan customizes and one the current version also changes, which a refusal leaves as is.
const ACTIVE = [['25.0.2', V25_0_2, 'record.mjs', 'apply.mjs'], ['25.0.3', 'c44b2bb', 'common.mjs', 'record.mjs']];

const assertBundled = (plan) => {
  for (const [path, bundled] of Object.entries(ALL)) {
    assert.deepEqual(readFileSync(join(plan, path)), readFileSync(join(ROOT, BUNDLE, bundled)), path);
  }
};
const git = (...args) => {
  const result = run('git', args, { cwd: ROOT });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.split(/\r?\n/).filter(Boolean);
};

for (const [version, release, customized, untouched] of ACTIVE) {
  test(`migrate an active plan of ${version} with its recorded patch, and refuse its ${customized} customized`, (t) => {
    const fixture = setup(t, { commit: release, helpers: ALL });
    if (!fixture) return;
    const { repo, plan, cli, migrate } = fixture;
    assert.equal(cli('record', '01', 'before').status, 0);
    repo.write('kept.txt', 'after\n');
    assert.equal(cli('record', '01', 'after').status, 0);
    const published = show(release, customized);
    writeFileSync(join(plan, 'patch', customized), `${published}// customized\n`);
    const custom = migrate();
    assert.notEqual(custom.status, 0);
    assert.match(custom.stderr, new RegExp(`customized.*patch/${customized.replace('.', '\\.')}`, 'i'));
    assert.equal(readFileSync(join(plan, 'patch', untouched), 'utf8'), show(release, untouched), 'no helper replaced');
    writeFileSync(join(plan, 'patch', customized), published);
    const historical = ['patch/01.patch', 'patch/01.state', 'review/times.log'].map((file) => [file, readFileSync(join(plan, file))]);
    const result = migrate();
    assert.equal(result.status, 0, result.stderr);
    assertBundled(plan);
    for (const [file, bytes] of historical) assert.deepEqual(readFileSync(join(plan, file)), bytes, file);
    assert.equal(cli('revert', '01').status, 0);
    assert.equal(readFileSync(join(repo.dir, 'kept.txt'), 'utf8'), 'before\n');
    assert.equal(cli('apply', '01').status, 0);
    assert.equal(readFileSync(join(repo.dir, 'kept.txt'), 'utf8'), 'after\n');
    assert.equal(migrate().status, 0);
  });
}

test('migrate a 7.0.1 plan that the migrator of 25.0.2 had already upgraded', (t) => {
  const fixture = setup(t, { commit: 'cc1d024', helpers: ALL });
  if (!fixture) return;
  const { repo, plan, local, migrate } = fixture;
  // The published migrator itself, run with the helpers it shipped beside it from an ignored folder of the project.
  for (const bundled of [...Object.values(ALL), 'migrate.mjs']) repo.write(`.temp/published/${bundled}`, show(V25_0_2, bundled));
  const earlier = run(process.execPath, [join(repo.dir, '.temp', 'published', 'migrate.mjs'), local], { cwd: repo.dir });
  assert.equal(earlier.status, 0, earlier.stderr);
  assert.equal(readFileSync(join(plan, 'patch', 'record.mjs'), 'utf8'), show(V25_0_2, 'record.mjs'));
  const result = migrate();
  assert.equal(result.status, 0, result.stderr);
  assertBundled(plan);
});

test('the helpers of every release tag from 6.2.0 on migrate to the bundled ones', (t) => {
  const bundledNow = readdirSync(join(ROOT, BUNDLE)).filter((name) => name.endsWith('.mjs') && name !== 'migrate.mjs');
  assert.deepEqual(Object.values(ALL).sort(), bundledNow.sort(), 'ALL of the migrate fixture names every bundled helper');
  const [shallow] = git('rev-parse', '--is-shallow-repository');
  const tags = git('tag', '--list', '--sort=version:refname').filter((tag) => {
    const version = /^(\d+)\.(\d+)\.\d+$/.exec(tag);
    return version && (Number(version[1]) > 6 || (version[1] === '6' && Number(version[2]) >= 2));
  });
  const missing = BASELINE.filter((tag) => !tags.includes(tag));
  if (shallow === 'true' || missing.length) {
    t.skip(`NOT CHECKED: which helpers were published needs the template's full history and release tags, and this clone ${
      shallow === 'true' ? 'is shallow' : `lacks the tags ${missing.join(', ')}`} (git fetch --unshallow --tags)`);
    return;
  }
  // One plan per distinct set of published helpers, with the tags that shipped it.
  const sets = new Map();
  for (const tag of tags) {
    const entries = git('ls-tree', `refs/tags/${tag}`, `${BUNDLE}/`)
      .map((line) => ({ line, name: line.slice(line.lastIndexOf('/') + 1) }))
      .filter(({ name }) => Object.values(ALL).includes(name));
    const key = entries.map(({ line }) => line).join('\n');
    if (!sets.has(key)) sets.set(key, { shipped: entries.map(({ name }) => name), tags: [] });
    sets.get(key).tags.push(tag);
  }
  const refused = [];
  for (const { shipped, tags: sharing } of sets.values()) {
    const helpers = Object.fromEntries(Object.entries(ALL).filter(([, bundled]) => shipped.includes(bundled)));
    const fixture = setup(t, { commit: `refs/tags/${sharing[0]}`, helpers });
    if (!fixture) return;
    const result = fixture.migrate();
    if (result.status === 0) assertBundled(fixture.plan);
    else refused.push(`${sharing[0]} to ${sharing.at(-1)}: ${result.stderr.trim()}`);
  }
  assert.deepEqual(refused, [], 'register in KNOWN of migrate.mjs the SHA-256 of each published copy it does not recognize');
});
