// Every claim that the coordinator writes the report of a plan or runs its commands says it may do it through one delegate at a time,
// in the readme documents and in the stop hook, as the skill and its references already say it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const parts = (path, separator) => readFileSync(join(ROOT, path), 'utf8').split('\n').flatMap((line) => line.split(separator));
const acts = /review\/report\.md|check\/(all|report)\.mjs|autora del informe|corrección del informe/;

test('the readme documents give the coordinator the report and its commands itself or through one delegate at a time', () => {
  const found = ['.readme/90-agent-skills.md', '.readme/92-agent-hooks.md', '.readme/96-template-adoption.md']
    .flatMap((path) => parts(path, /\. (?=[A-ZÁÉÍÓÚ])/).filter((part) => /coordinador/.test(part) && acts.test(part)).map((part) => [path, part]));
  assert.equal(found.length, 4, 'the four places of the readme that keep the report or its commands in the coordinator');
  for (const [path, part] of found) assert.ok(part.includes('mediante un delegado cada vez'), `${path}: ${part.slice(0, 80)}`);
});

test('the stop hook says the coordinator writes the report itself or through one delegate at a time', () => {
  const hook = parts('.scripts/plan-stop.mjs', '\n').filter((part) => /coordinator/.test(part));
  assert.equal(hook.length, 1, 'the one line of plan-stop.mjs that names the coordinator');
  assert.ok(hook[0].includes('through one delegate at a time'), hook[0].slice(0, 80));
});
