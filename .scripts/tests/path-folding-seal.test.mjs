// The functions of the template seal and the reserved template-only paths against the spellings path-folding-fixture.mjs
// describes.

import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { DOTLESS_I, FL, KELVIN, LONG_S, ST, disk, normalizations } from './path-folding-fixture.mjs';
import { run } from './support.mjs';
import { EXCEPTIONS, derived } from './template-seal-fixture.mjs';

const RUNNER = '.scripts/run-checks.mjs';
const RUNNER_VARIANT = `.scripts/run-check${LONG_S}.mjs`;
const EXCEPTIONS_VARIANT = `.agents/template-exception${LONG_S}.json`;

// What an export of the project's own copy of a script returns from its root, in a process of its own, as in a hook.
function call(repo, script, expression) {
  const code = `import * as script from './.scripts/${script}'; console.log(JSON.stringify(script.${expression}));`;
  const result = run(process.execPath, ['--input-type=module', '-e', code], { cwd: repo.dir });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}
const sealGuard = (repo) => (path) => call(repo, 'template-seal.mjs', `sealGuard(${JSON.stringify(path)})`);
const isReserved = (repo) => (path) =>
  call(repo, 'write-scope-template-only.mjs', `reservedWrite(${JSON.stringify([join(repo.dir, path)])}, ${JSON.stringify(repo.dir)})`) !== null;

const SEAL = [
  ['AGENTS.md', `AGENT${LONG_S}.md`, 'sealed'],
  ['.claude/settings.json', `.claude/${LONG_S}ettings.json`, 'sealed'],
  ['.agents/template-manifest.json', `.agents/template-manife${ST}.json`, 'sealed'],
  ['.agents/skills/start/SKILL.md', `.agents/s${KELVIN}ills/start/SKILL.md`, 'sealed'],
  [EXCEPTIONS, EXCEPTIONS_VARIANT, 'control'],
  ['.github/workflows/template-checks.yml', `.github/work${FL}ows/template-checks.yml`, 'control'],
];
for (const [name, variant, kind] of SEAL) {
  test(`sealGuard answers '${kind}' for ${variant} where the disk reads it as ${name}`, (t) => {
    disk(t).check(name, variant, sealGuard(derived(t)), kind);
  });
}

test('sealGuard normalizes the written path no more times for a longer manifest', (t) => {
  if (!disk(t).same('.scripts', '.SCRIPTS')) return t.skip('this disk tells letter case apart, so the seal folds no name');
  const written = `${LONG_S}ource.js`;
  const extra = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`extra/${i}.md`, '0'.repeat(40)]));
  const [few, many] = [(files) => files, (files) => ({ ...files, ...extra })].map((manifest) =>
    normalizations(derived(t, { manifest }), 'template-seal.mjs', `sealGuard(${JSON.stringify(written)})`, written));
  assert.ok(few > 0, 'the written path was never normalized, so the counts prove nothing');
  assert.equal(many, few, `sealGuard normalized the written path ${few} times, and ${many} times with 40 more manifest entries`);
});

for (const suffix of ['', '.bak']) {
  test(`reservedWrite finds ${RUNNER_VARIANT}${suffix} where the disk reads it as ${RUNNER}${suffix}`, (t) => {
    disk(t).check(RUNNER + suffix, RUNNER_VARIANT + suffix, isReserved(derived(t)), true);
  });

  test(`reservedOnDisk lists an existing ${RUNNER_VARIANT}${suffix}, as written, where the disk reads it as ${RUNNER}${suffix}`, (t) => {
    const repo = derived(t);
    const lists = (name) => {
      repo.write(`.scripts/${name}`, 'x\n');
      const listed = call(repo, 'write-scope-template-only.mjs', 'reservedOnDisk()');
      rmSync(join(repo.dir, '.scripts', name));
      return listed.includes(`.scripts/${name}`);
    };
    disk(t).check(`run-checks.mjs${suffix}`, `run-check${LONG_S}.mjs${suffix}`, lists, true);
  });
}

test('an exclusion that names the runner in a spelling the disk reads as its name reserves it', (t) => {
  const repo = derived(t);
  const exempt = (path) => {
    repo.write('.claude/settings.json', JSON.stringify({ sandbox: { excludedCommands: [`node ${path} *`] } }));
    return isReserved(repo)(RUNNER);
  };
  disk(t).check(RUNNER, RUNNER_VARIANT, exempt, true);
});

test('plain and upper-case names keep the answers of the seal and the reservation', (t) => {
  const repo = derived(t);
  const [ask, reserved, { same, check }] = [sealGuard(repo), isReserved(repo), disk(t)];
  assert.deepEqual(['AGENTS.md', EXCEPTIONS, 'README.md', '.docs/plan.md', 'own.md'].map(ask), ['sealed', 'control', null, null, null]);
  check('AGENTS.md', 'agents.md', ask, 'sealed');
  // Comparing two spellings there would pass with both sealed: AGENTS.MD is another file, so nothing seals it.
  if (!same('AGENTS.md', 'AGENTS.MD')) assert.equal(ask('AGENTS.MD'), null, 'AGENTS.MD');
  assert.deepEqual([RUNNER, `${RUNNER}.bak`, RUNNER.toUpperCase(), '.scripts/run-check.mjs'].map(reserved), [true, true, true, false]);
});

test('names that only look like a guarded one stay free of the seal and the reservation', (t) => {
  const repo = derived(t);
  const [ask, { same }] = [sealGuard(repo), disk(t)];
  for (const path of [`AGENT${LONG_S}.mdx`, `${EXCEPTIONS_VARIANT}.bak`, `.doc${LONG_S}/plan.md`]) assert.equal(ask(path), null, path);
  assert.equal(isReserved(repo)(`.scripts/run-check${LONG_S}-mine.mjs`), false);
  const dotless = `.agents/template-except${DOTLESS_I}ons.json`;
  if (!same(EXCEPTIONS, dotless)) assert.equal(ask(dotless), null, dotless);
});
