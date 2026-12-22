import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT, hookFor, makeRepo, runClientHook } from './support.mjs';

const ROUTING = [
  '# AGENTS.md',
  '',
  '## Instruction routing',
  '',
  '- `05-layout.md`: when moving code or removing directories.',
  '- `06-commands.md`: before running or recommending commands.',
  '',
].join('\n');

for (const client of ['claude', 'codex']) {
  const hook = () => hookFor(client, 'UserPromptSubmit', 'remind-instructions.mjs');

  test(`${client}: the instruction reminder lists only the path of each module on every turn`, (t) => {
    const repo = makeRepo(t);
    repo.write('AGENTS.md', ROUTING);
    repo.write('sub/keep.txt', 'kept\n');
    const turn = () => runClientHook(client, hook(), repo, { cwd: join(repo.dir, 'sub'), input: { session_id: 'one' } });

    const paths = turn();
    assert.equal(paths.status, 0, paths.stderr);
    assert.equal(paths.stderr, '');
    // The reminder holds the routing sentence and the module list, and no summary of the delegation rule, which AGENTS.md states and the delegation module develops.
    assert.doesNotMatch(paths.stdout, /Delegation|delegat|converses|subagent|fast tier/i);
    assert.equal(paths.stdout, 'Instruction routing (AGENTS.md): apply its core rules on every turn; before acting, load every module below whose condition matches this request; AGENTS.md states when each applies.\n.agents/instructions/05-layout.md\n.agents/instructions/06-commands.md\n');
    assert.match(paths.stdout, /^\.agents\/instructions\/05-layout\.md$/m);
    assert.match(paths.stdout, /^\.agents\/instructions\/06-commands\.md$/m);
    assert.doesNotMatch(paths.stdout, /when moving code|before running or recommending/);

    // Nothing is recorded between runs: every turn gets the same reminder.
    assert.equal(turn().stdout, paths.stdout);
    assert.equal(existsSync(join(repo.dir, '.temp')), false);
  });

  test(`${client}: the instruction reminder prints nothing without routing entries`, (t) => {
    const repo = makeRepo(t);
    assert.equal(runClientHook(client, hook(), repo).stdout, '');
    repo.write('AGENTS.md', '# AGENTS.md\n\nNo routing table yet.\n');
    const result = runClientHook(client, hook(), repo);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, '');
  });

  test(`${client}: no hook runs when a session starts`, () => {
    assert.throws(() => hookFor(client, 'SessionStart', 'remind-instructions.mjs'));
  });
}

// The script and the document of the hooks describe the reminder as it is: the routing sentence and the module paths, with no delegation summary kept by hand.
test('the reminder script holds no delegation text, not even in its header comment', () => {
  const script = readFileSync(join(ROOT, '.scripts', 'remind-instructions.mjs'), 'utf8');
  assert.doesNotMatch(script, /delegat|orchestrat|working rule/i);
});

test('the hooks document no longer says that the reminder summarizes the delegation rule', () => {
  const doc = readFileSync(join(ROOT, '.readme', '92-agent-hooks.md'), 'utf8');
  const row = doc.split('\n').find((line) => line.includes('`.scripts/remind-instructions.mjs`') && line.startsWith('| Recuerda'));
  assert.ok(row, 'the table row of the reminder hook');
  assert.doesNotMatch(row, /orquesta|delega/);
  const paragraph = doc.split('\n').find((line) => line.startsWith('El recordatorio de instrucciones no guarda estado'));
  assert.ok(paragraph, 'the paragraph of the reminder hook');
  assert.doesNotMatch(paragraph, /regla de delegación|orquesta|nivel rápido/);
});
