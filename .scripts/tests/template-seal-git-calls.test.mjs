import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { template } from './template-manifest-fixture.mjs';
import { derived, guard } from './template-seal-fixture.mjs';

const FEW = 2;
const MANY = 40;
const names = (count) => Array.from({ length: count }, (_, i) => `out/file${i}.txt`);
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const patch = (paths) => ({ tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n${paths.map((path) => `*** Add File: ${path}\n+x`).join('\n')}\n*** End Patch\n` } });
// Calls that name `count` paths in the project: touch and cp create each, and a patch adds each.
const CALLS = [
  ['claude', 'touch', (count) => bash(`touch ${names(count).join(' ')}`)],
  ['claude', 'cp', (count) => bash(`cp ${names(count).join(' ')} out/`)],
  ['codex', 'mv', (count) => bash(`mv ${names(count).join(' ')} out/`)],
  ['codex', 'apply_patch', (count) => patch(names(count))],
];

// The git processes the write guard starts for one call: each one appends a line to the file GIT_TRACE names, which is
// set only while the hook runs, so the fixture's own git calls never count.
function gitCalls(repo, client, input) {
  const trace = join(repo.dir, '.git', 'guard-trace.txt');
  rmSync(trace, { force: true });
  process.env.GIT_TRACE = trace;
  let decision;
  try {
    decision = guard(repo, client, input);
  } finally {
    delete process.env.GIT_TRACE;
  }
  const lines = existsSync(trace) ? readFileSync(trace, 'utf8').split('\n') : [];
  return { decision, calls: lines.filter((line) => /trace: (?:built-in|exec): /.test(line)).length };
}

// Without a git call a count of zero would equal itself, so a trace that stops working fails these tests.
function assertBounded(repo, [client, name, input]) {
  const few = gitCalls(repo, client, input(FEW));
  const many = gitCalls(repo, client, input(MANY));
  assert.ok(few.calls > 0, `${client} ${name}: the trace saw no git call`);
  assert.equal(many.calls, few.calls, `${client} ${name}: ${FEW} paths start ${few.calls} git processes, ${MANY} start ${many.calls}`);
  assert.deepEqual(many.decision, few.decision, `${client} ${name}`);
}

for (const call of CALLS) {
  test(`${call[0]}: the seal of a derived project starts as many git processes for ${MANY} paths of ${call[1]} as for ${FEW}`, (t) => {
    assertBounded(derived(t), call);
  });

  test(`${call[0]}: the write guard of a template checkout starts as many git processes for ${MANY} paths of ${call[1]} as for ${FEW}`, (t) => {
    assertBounded(template(t), call);
  });
}
