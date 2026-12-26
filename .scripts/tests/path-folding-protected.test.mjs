// shellWrites against the spellings path-folding-fixture.mjs describes. A protected path that exists is resolved to the
// name the disk stores, so what the text alone must recognize is one not yet created.

import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { CAPITAL_SHARP_S, DOTLESS_I, FI, KELVIN, LONG_S, SHARP_S, ST, disk, normalizations } from './path-folding-fixture.mjs';
import { project } from './protected-paths-fixture.mjs';

// One name composed (NFC) and decomposed (NFD), which APFS reads as one.
const COMPOSED = 'se\u00F1ales';
const DECOMPOSED = 'sen\u0303ales';
const MISSING = ['secrets', 'assets', 'first/ticket.json', COMPOSED];
const PLACES = [...MISSING, 'docs'];
const COMMANDS = [(path) => `echo x > ${path}`, (path) => `touch ${path}/new.txt`, (path) => `cd sub && cp a ../${path}`, (path) => `cd ${path} && touch new.txt`];
const placed = (t) => project(t, { sandbox: { filesystem: { denyWrite: PLACES } } });
const found = (repo, command) => shellWrites(command, { readings: [false], cwd: repo.dir, root: repo.dir, paths: PLACES });

const VARIANTS = [
  ['secrets', `${LONG_S}ecret${LONG_S}`], ['assets', `a${SHARP_S}ets`], ['assets', `a${CAPITAL_SHARP_S}ets`],
  ['first/ticket.json', `${FI}rst/ticket.json`], ['first/ticket.json', `fir${ST}/tic${KELVIN}et.json`],
];
for (const [name, variant] of VARIANTS) {
  test(`a command that creates ${variant} is found where the disk reads it as the protected ${name}`, (t) => {
    const { check } = disk(t);
    const repo = placed(t);
    for (const command of COMMANDS) check(name, variant, (path) => found(repo, command(path)), name);
  });
}

test(`a command that creates ${DECOMPOSED} decomposed (NFD) is found where the disk reads it as the composed (NFC) name`, (t) => {
  const { check } = disk(t);
  const repo = placed(t);
  for (const command of COMMANDS) check(COMPOSED, DECOMPOSED, (path) => found(repo, command(path)), COMPOSED);
});

test('shellWrites normalizes the written path no more times for more protected paths', (t) => {
  if (process.platform === 'linux') return t.skip('shellWrites folds no name on Linux');
  const repo = placed(t);
  const written = `${LONG_S}ource.js`;
  const [few, many] = [1, 40].map((length) => {
    const options = { readings: [false], cwd: repo.dir, root: repo.dir, paths: Array.from({ length }, (_, i) => `place${i}`) };
    const expression = `shellWrites(${JSON.stringify(`echo x > ${written}`)}, ${JSON.stringify(options)})`;
    return normalizations(repo, 'protected-paths.mjs', expression, written);
  });
  assert.ok(few > 0, 'the written path was never normalized, so the counts prove nothing');
  assert.equal(many, few, `shellWrites normalized the written path ${few} times with 1 protected path and ${many} times with 40`);
});

test('a new file in an existing protected folder is found in a spelling the disk reads as the name of the folder', (t) => {
  const repo = placed(t);
  disk(t).check('docs', `doc${LONG_S}`, (path) => found(repo, `echo x > ${path}/new.md`), 'docs');
});

test('plain and upper-case names keep their answers', (t) => {
  const repo = placed(t);
  for (const name of MISSING) for (const command of COMMANDS) assert.equal(found(repo, command(name)), name, command(name));
  disk(t).check('secrets', 'SECRETS', (path) => found(repo, `rm ${path}`), 'secrets');
});

test('names that only look like a protected one stay free', (t) => {
  const repo = placed(t);
  for (const path of ['secrets-old', `${LONG_S}ecretz`, `${LONG_S}ecrets-old/a`, `a${SHARP_S}et`, `${FI}rs/ticket.json`]) {
    assert.equal(found(repo, `rm ${path}`), null, path);
  }
  const dotless = `f${DOTLESS_I}rst/ticket.json`;
  if (!disk(t).same('first/ticket.json', dotless)) assert.equal(found(repo, `rm ${dotless}`), null, dotless);
});

// The disk that runs a command reads its name as it reads a path.
const CALLS = [
  ['sed', `${LONG_S}ed`, (command) => `${command} -i s/a/b/ secrets`],
  ['install', `in${LONG_S}tall`, (command) => `${command} a secrets`],
  ['install', `in${ST}all`, (command) => `${command} a secrets`],
  ['unlink', `unlin${KELVIN}`, (command) => `${command} secrets`],
];
for (const [name, variant, call] of CALLS) {
  test(`a write by ${variant} is found where the disk reads it as the command ${name}`, (t) => {
    const repo = placed(t);
    disk(t).check(name, variant, (command) => found(repo, call(command)), 'secrets');
  });
}

test('lower and upper-case command names keep their answer, and names of no listed command stay free', (t) => {
  const repo = placed(t);
  for (const name of ['sed', 'SED']) assert.equal(found(repo, `${name} -i s/a/b/ secrets`), 'secrets', name);
  for (const name of [`${LONG_S}edx`, `${LONG_S}ad`]) assert.equal(found(repo, `${name} -i s/a/b/ secrets`), null, name);
  const dotless = `${DOTLESS_I}nstall`;
  if (!disk(t).same('install', dotless)) assert.equal(found(repo, `${dotless} a secrets`), null, dotless);
});
