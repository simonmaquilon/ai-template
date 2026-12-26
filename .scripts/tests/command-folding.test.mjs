// What staging-reader.mjs finds behind a shell, a wrapper, xargs, or make in the spellings command-folding-fixture.mjs
// describes, asked through the staging guard; command-folding-consumers.test.mjs asks its other readers.

import assert from 'node:assert/strict';
import test from 'node:test';
import { isBulk } from '../bulk-staging.mjs';
import { BASH, HIDING, MAKE, NOT_HIDING, PWSH, STDBUF, SUDO, XARGS, missed } from './command-folding-fixture.mjs';
import { DOTLESS_I, KELVIN, LONG_S } from './path-folding-fixture.mjs';
import { makeRepo } from './support.mjs';

// A command that stages in bulk, with % where its program goes, the plain name, and other spellings that run it.
const SHELLS = [
  ['% -c "git add -A"', 'bash', [BASH, `BA${LONG_S}H`, `/bin/${BASH}`]], ["% -lc 'git add .'", 'zsh', [`z${LONG_S}h`, `/bin/z${LONG_S}h`]],
  ['% -c "git add -A"', 'sh', [`${LONG_S}h`, `/bin/${LONG_S}h`]], ['% -c "git add -A"', 'ksh', [`k${LONG_S}h`, `${KELVIN}sh`]],
  ["% <<'EOF'\ngit add -A\nEOF", 'dash', [`da${LONG_S}h`]], ['% stage.sh', 'bash', [BASH, `/bin/${BASH}`]],
  ['% -Command "git add -A"', 'pwsh', [PWSH, `/usr/local/bin/${PWSH}`]], ['% -Command "git add -A"', 'powershell', [`power${LONG_S}hell`]],
];
const WRAPPERS = [
  ['% git add -A', 'sudo', [SUDO, 'SUDO', '/usr/bin/sudo', `/usr/bin/${SUDO}`]], ['% -u root git add -A', 'sudo', [SUDO, 'SUDO', '/usr/bin/sudo']],
  ['% A=1 git add -A', 'env', ['ENV', '/usr/bin/env', '/usr/bin/ENV']], ['% -u HOME git add -A', 'env', ['ENV', '/usr/bin/env']],
  ['% -oL git add -A', 'stdbuf', [STDBUF, 'STDBUF', `/usr/bin/${STDBUF}`]], ['% -o L git add -A', 'stdbuf', [STDBUF, 'STDBUF', '/usr/bin/stdbuf']],
  ['% 5 git add -A', 'timeout', ['TIMEOUT', '/usr/bin/timeout']], ['% -s KILL 5 git add -A', 'timeout', ['TIMEOUT', '/usr/bin/timeout']],
  ['% -n 10 git add -A', 'nice', ['NICE', '/usr/bin/nice']], ['% git add -A', 'nohup', ['NOHUP', '/usr/bin/nohup']],
  ['% -p git add -A', 'time', ['TIME', '/usr/bin/time']], ['% git add -A', 'command', ['COMMAND', '/usr/bin/command']],
  [`% ${BASH} -c "git add -A"`, 'env', ['ENV']], ['% nice -n 5 git add -A', 'sudo', [SUDO]],
  // Only the shell knows exec, so it has no other spelling.
  ['% git add -A', 'exec', []], ['% bash -c "git add -A"', 'exec', []],
];
const XARGS_CALLS = [
  ['git diff --name-only | % git add', 'xargs', [XARGS, 'XARGS', '/usr/bin/xargs', `/usr/bin/${XARGS}`]],
  ['% -n 1 git add', 'xargs', [XARGS, 'XARGS', '/usr/bin/xargs']], ['env % git add', 'xargs', [XARGS, 'XARGS']],
];
const MAKE_CALLS = [
  ['% stage', 'make', [MAKE, 'MAKE', '/usr/bin/make', `/usr/bin/${MAKE}`]], ['% -f other.mk sweep', 'make', [MAKE, 'MAKE', '/usr/bin/make']],
  ['env % stage', 'make', [MAKE, 'MAKE']],
];
const GROUPS = { shell: SHELLS, wrapper: WRAPPERS, xargs: XARGS_CALLS, make: MAKE_CALLS };
const READINGS = { POSIX: [false], PowerShell: [true] };

// A repository with scripts and make targets that stage in bulk, and the staging guard's answer for a command in it.
function guard(t) {
  const repo = makeRepo(t);
  repo.write('stage.sh', 'git add -A\n');
  repo.write('Makefile', 'stage:\n\tgit add -A\nsafe:\n\tgit add src/a.ts\n');
  repo.write('other.mk', 'sweep:\n\tgit add --all\n');
  return { repo, bulk: (command, readings = [false]) => isBulk(command, { readings, cwd: repo.dir }) };
}

for (const [group, cases] of Object.entries(GROUPS)) {
  for (const [reading, readings] of Object.entries(READINGS)) {
    test(`${group}: a command behind it is found in every spelling that runs it (${reading} reading)`, (t) => {
      const { bulk } = guard(t);
      const commands = cases.flatMap(([command, , spellings]) => spellings.map((name) => command.replace('%', name)));
      assert.deepEqual(missed(commands, (command) => bulk(command, readings)), [], `missed behind ${group}`);
    });

    test(`${group}: a command behind its plain name keeps being found (${reading} reading)`, (t) => {
      const { bulk } = guard(t);
      const commands = cases.map(([command, name]) => command.replace('%', name));
      assert.deepEqual(missed(commands.map((command) => command.replace(BASH, 'bash')), (command) => bulk(command, readings)), []);
    });
  }
}

test('a disguised wrapper in an argument list, or in a script file that runs by path, hides nothing', (t) => {
  const { repo, bulk } = guard(t);
  repo.write('wrap.sh', `${SUDO} git add -A\n`);
  const commands = [[SUDO, 'git', 'add', '-A'], ['/usr/bin/env', 'git', 'add', '-A'], [BASH, '-c', 'git add -A'], './wrap.sh', 'bash wrap.sh'];
  assert.deepEqual(missed(commands, bulk), []);
});

// make runs $(MAKE) in the folder its -C names, which the reader does not follow, so it leaves that call unread instead of
// judging the target of the same name in another makefile.
test('a recipe that runs $(MAKE) is not read as one that runs make, while the rest of the recipe is', (t) => {
  const { repo, bulk } = guard(t);
  const recipes = ['$(MAKE) stage', '${MAKE} stage', '@$(MAKE) -C sub stage', 'cd sub && $(MAKE) stage', 'env A=1 $(MAKE) stage'];
  repo.write('sub/Makefile', 'stage:\n\tgit add -A\n');
  repo.write('nested.mk', `${recipes.map((recipe, i) => `r${i}:\n\t${recipe}\n`).join('')}mixed:\n\t$(MAKE) safe && git add -A\nplain:\n\tmake stage\n`);
  assert.deepEqual(recipes.filter((_, i) => bulk(`make -f nested.mk r${i}`)), []);
  assert.deepEqual(missed(['make -f nested.mk mixed', 'make -f nested.mk plain', 'MAKE -f nested.mk mixed'], bulk), []);
});

test('nine recipes that each run the next one through $(MAKE) leave a readable command', (t) => {
  const { repo, bulk } = guard(t);
  repo.write('chain.mk', `${Array.from({ length: 9 }, (_, i) => `c${i}:\n\t$(MAKE) -f chain.mk c${i + 1}\n`).join('')}c9:\n\techo done\n`);
  assert.equal(bulk('make -f chain.mk c0'), false);
});

// A path may lead to a script of the project that only shares the name, whose text was already read.
test('a project script named as a wrapper, xargs, or make is still read when it runs by path', (t) => {
  const { repo, bulk } = guard(t);
  const names = ['sudo', 'env', 'time', 'xargs', 'make'];
  for (const name of names) repo.write(`tools/${name}`, '#!/bin/sh\ngit add -A\n');
  const commands = names.flatMap((name) => [`./tools/${name}`, `./tools/${name} safe`, `cd docs; ./tools/${name} src/a.ts`]);
  assert.deepEqual(missed(commands, bulk), []);
  assert.equal(bulk("$tool = './tools/env'", [true]), false, 'a path only assigned in PowerShell runs nothing');
});

test('the disguised forms let explicit staging through, and other names and shell words hide what follows as before', (t) => {
  const { bulk } = guard(t);
  const free = [
    ...HIDING.map((hide) => hide('git add src/a.ts')), ...NOT_HIDING.map((prefix) => prefix('git add -A')),
    `${MAKE} safe`, '/usr/bin/make safe', `${MAKE}r stage`, `${XARGS}x git add`, `n${DOTLESS_I}ce -n 5 git add -A`, `t${DOTLESS_I}me git add -A`,
    `${LONG_S}tdbuff -oL git add -A`, 'SUDO', '/usr/bin/env', `${BASH} -c ""`, `${XARGS} echo`,
  ];
  for (const readings of Object.values(READINGS)) assert.deepEqual(free.filter((command) => bulk(command, readings)), []);
});

test('a wrapper name that is an argument, an assignment, or quoted text wraps nothing', (t) => {
  const { bulk } = guard(t);
  const free = [
    `echo ${SUDO} git add -A`, 'echo SUDO git add -A', 'grep MAKE Makefile', 'which SUDO', `git add src/${SUDO}`, 'ENV=prod git add src/a.ts',
    'MAKE=1 git add src/a.ts', `git commit -m "SUDO git add -A"`, `git commit -m "${BASH} -c 'git add -A'"`, `echo "${SUDO} git add -A"`, `# ${SUDO} git add -A`,
  ];
  for (const readings of Object.values(READINGS)) assert.deepEqual(free.filter((command) => bulk(command, readings)), []);
});
