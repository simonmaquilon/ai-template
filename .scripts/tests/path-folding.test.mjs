// What the registered hooks decide, end to end, about a guarded path in the spellings path-folding-fixture.mjs describes;
// path-folding-seal.test.mjs and path-folding-protected.test.mjs judge the functions behind them.

import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { FI, LONG_S, disk } from './path-folding-fixture.mjs';
import { before, project, reason } from './protected-paths-fixture.mjs';
import { ROOT } from './support.mjs';
import { EXCEPTIONS, derived, guard, seal } from './template-seal-fixture.mjs';

// The decision of the write-scope hook, 'ask' or 'deny', or undefined when it stays silent.
const TOOLS = {
  claude: (repo) => (path) => guard(repo, 'claude', { tool_name: 'Write', tool_input: { file_path: join(repo.dir, path), content: 'x' } })?.[0],
  codex: (repo) => (path) => guard(repo, 'codex', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Add File: ${path}\n+x\n*** End Patch\n` } })?.[0],
  shell: (repo) => (path) => guard(repo, 'claude', { tool_name: 'Bash', tool_input: { command: `echo {} > ${path}` } })?.[0],
};

for (const [by, decision] of [['claude', 'ask'], ['shell', 'ask'], ['codex', 'deny']]) {
  test(`a write by ${by} to the exceptions list, not yet created, is guarded in a spelling the disk reads as its name`, (t) => {
    disk(t).check(EXCEPTIONS, `.agents/template-exception${LONG_S}.json`, TOOLS[by](derived(t)), decision);
  });
}

test('an existing sealed file is denied in a spelling the disk reads as its name', (t) => {
  disk(t).check('AGENTS.md', `AGENT${LONG_S}.md`, TOOLS.claude(derived(t)), 'deny');
});

test('a deleted sealed file is denied in a spelling the disk reads as its name', (t) => {
  const repo = derived(t);
  rmSync(join(repo.dir, 'AGENTS.md'));
  disk(t).check('AGENTS.md', `AGENT${LONG_S}.md`, TOOLS.claude(repo), 'deny');
});

for (const suffix of ['', '.bak']) {
  const names = [`run-checks.mjs${suffix}`, `run-check${LONG_S}.mjs${suffix}`];

  for (const client of ['claude', 'codex']) {
    test(`${client}: creating the reserved .scripts/${names[1]} is denied where the disk reads it as ${names[0]}`, (t) => {
      disk(t).check(...names.map((name) => `.scripts/${name}`), TOOLS[client](derived(t)), 'deny');
    });
  }

  test(`the seal notice names an existing .scripts/${names[1]} where the disk reads it as ${names[0]}`, (t) => {
    const repo = derived(t);
    const noticed = (name) => {
      repo.write(`.scripts/${name}`, 'x\n');
      const notice = seal(repo);
      rmSync(join(repo.dir, '.scripts', name));
      return notice.includes(`the project holds .scripts/${name};`);
    };
    disk(t).check(...names, noticed, true);
  });
}

const OBSERVE = '.playwright/observe.config.json';
const COMMANDS = [
  [OBSERVE, `.playwright/ob${LONG_S}erve.config.json`, OBSERVE], [OBSERVE, `.playwright/observe.con${FI}g.json`, OBSERVE],
  ['.scripts/new.mjs', `.${LONG_S}cripts/new.mjs`, '.scripts'],
];
for (const client of ['claude', 'codex']) {
  for (const [name, variant, protects] of COMMANDS) {
    test(`${client}: with this repository's settings, a command that creates ${variant} is stopped where the disk reads it as ${name}`, (t) => {
      const repo = project(t, readFileSync(join(ROOT, '.claude', 'settings.json'), 'utf8'));
      const named = (path) => {
        const result = before(client, repo, `echo {} > ${path}`);
        return result.status === 0 && result.stdout === '' ? 'silent' : /writes "([^"]+)"/.exec(reason(client, result, path))?.[1];
      };
      disk(t).check(name, variant, named, protects);
    });
  }
}
