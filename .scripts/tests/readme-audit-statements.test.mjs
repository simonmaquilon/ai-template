// What three template documents say after a pre-release audit corrected them: which file pins the version run-pinned and the CI
// tests use, what run-pinned does without .docs/stack.md, and that no rule makes the session detect a verifier's edits.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const read = (...path) => readFileSync(join(ROOT, ...path), 'utf8');

test('the documents say that the stack hook and run-pinned read tool-versions.json, that the CI tests run the registered versions, and that no rule makes the session detect the verifier edits', () => {
  const adoption = read('.readme', '96-template-adoption.md');
  const ci = read('.readme', '94-template-ci.md');
  assert.ok(adoption.includes('solo ejecuta los paquetes que registra `.agents/tool-versions.json`'));
  assert.ok(!adoption.includes('`run-pinned.mjs` falla'));
  assert.ok(ci.includes('la versión que registra `.agents/tool-versions.json`'));
  assert.ok(!ci.includes('en la versión que fija `.docs/stack.md`'));
  const subagents = read('.readme', '97-agent-subagents.md');
  assert.ok(subagents.includes('Ninguna regla manda a la sesión detectarlo.'));
  assert.ok(!subagents.includes('git status --short'));
  assert.ok(!subagents.includes('lo detecta'));
  assert.ok(!subagents.includes('La sesión lo detecta comparando'));
});
