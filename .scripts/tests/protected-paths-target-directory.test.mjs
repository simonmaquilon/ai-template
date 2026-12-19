import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason, silent } from './protected-paths-fixture.mjs';
import { WINDOWS } from './support.mjs';

// As GNU reads cp, ln, and install, -t, --target-directory, and --target-directory= name the folder they put their files in,
// with the option at any position, so every operand is a source, which they only read: a protected path among them is no
// write, and the BSD and macOS reading, which takes the last word as the destination, must not make that source the
// destination. -T takes no value, on the other hand: the word after it is an operand, so the last operand is still the
// destination, a flag behind it included. mv removes what it moves, so its protected source counts as written whichever way
// its destination is named, as in 17.0.5. The folder may also be glued to the letter, as in -t.scripts or -rtout, but only
// when -t itself starts a word or ends a group of flags: after -m, -o, -g, or -S the rest of the word is that option's
// value, so install -mtx a .scripts/x.mjs sets the mode tx and still writes its last operand. BSD and macOS end the options
// at the first operand, though, so a -t, glued or not, or a --target-directory after one is a file, and the last word is the
// destination there, which counts beside the folder GNU reads. P is protected with its contents; out is a folder nobody protects.
const P = '.scripts/x.mjs';
const MESSAGE = (path) => new RegExp(`^AGENTS\\.md: this command writes ${JSON.stringify(path).replaceAll('.', '\\.')}, which the project protects `
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

// A protected source copied, linked, or installed into a destination nobody protects.
const SOURCES = [`cp -t out ${P}`, `ln -s -t out ${P}`, `install -t out ${P}`, `cp --target-directory=out ${P}`, `cp --target-directory out ${P}`,
  `cp ${P} -T out/x`, `cp -rt out ${P}`];
// A protected source that mv moves, whose destination is named by its target-directory option.
const MOVED = [`mv -t out ${P}`, `mv --target-directory=out ${P}`, `mv --target-directory out ${P}`];
// A protected folder named as the target directory, with the source behind it.
const FOLDERS = [`cp -t ${P} a`, `cp --target-directory=${P} a`, `ln -s -t ${P} a`, `cp -rt ${P} a`];
// A protected path that is the destination operand of a command whose -T takes no value, with a flag behind it or before the source.
const AFTER_T = [`cp a -T ${P} -v`, `cp -T a ${P}`, `ln -s a -T ${P} -v`, `install -T a ${P} -d`];
// As GNU reads cp -path a P, it is -p, -a, and -t h: the folder h is nobody's, so the protected path is a source that is only
// read. That is what the Bash tool gives today, and it stays so, whatever the PowerShell reading below changes.
const GNU_FLAGS = [`cp -path a ${P}`];
// A protected source copied into a folder glued to -t, alone or last in a group of flags, which is nobody's.
const GLUED_SOURCES = [`cp -tout ${P}`, `cp -rtout ${P}`];
// A protected folder glued to -t, with the source behind it.
const GLUED_FOLDERS = ['cp -t.scripts a', 'cp -rt.scripts a', 'ln -st.scripts a', 'install -t.scripts a'];
// The -t after -m is part of the mode, as GNU reads -mtx, so no folder is named and the last operand is the destination.
const MODE_VALUE = [`install -mtx a ${P}`];
// A target option after the first operand: GNU reads the folder out or h, BSD takes the option for a file and the protected last word as the destination.
const AFTER_OPERAND = [`cp a -tout ${P}`, `cp a -vt.x ${P}`, `cp a -path ${P}`, `ln -s a -tout ${P}`, `install a -tout ${P}`, `cp a -t out ${P}`,
  `cp a --target-directory=out ${P}`];
// The value of an option, in its own word, is no operand, so the -t after it still comes before the first operand, and no
// reading takes the protected source for the destination. macOS ln has no -S, so ln -S .bak -t out P is read as GNU does,
// with .bak the suffix, and the same holds for -sS.
const VALUE_BEFORE_T = [`install -m 644 -t out ${P}`, `cp --suffix .bak -t out ${P}`, `install -o root -g wheel -t out ${P}`,
  `install --mode 644 -t out ${P}`, `ln -S .bak -t out ${P}`, `ln -sS .bak -t out ${P}`];
// macOS install takes a value for -B, -D, -f, -h, -l, -M, -N, and -T too, besides -m, -o, and -g, and in a group the first of
// them takes the rest of the word: -Bm is -B with the value m, so the .bak is the first operand, and the -t after it is a file
// and the protected last word the destination. -D -m 644 is -D with the value -m, so 644 is the first operand. The GNU form
// install -Dm 644 -t out P, which creates folders and sets the mode, counts as written too, as the user decided.
const BSD_INSTALL = [`install -Bm .bak -tout ${P}`, `install -Dm .bak -tout ${P}`, `install -Tm .bak -tout ${P}`, `install -lm .bak -tout ${P}`,
  `install -D -m 644 -tout ${P}`, `install -M -o root -tout ${P}`, `install -D -m 644 -t out ${P}`, `install -Dm 644 -t out ${P}`];
// When the last word before a -t, glued or not, is a macOS install option that takes a value and has none yet, -B, -D, -M, -T,
// or -m even in a group, BSD gives it the -t word itself as its value, so the word after is the first operand and the protected
// last word is the destination, whatever folder GNU reads in the -t.
const PENDING_VALUE = [`install -D -t a ${P}`, `install -B -t a ${P}`, `install -T -t a ${P}`, `install -vD -t a ${P}`, `install -m 644 -D -t a ${P}`,
  `install -D -tout a ${P}`, `install -M -tout a ${P}`, `install -bB -tout a ${P}`];
// -S takes no value in BSD install and in macOS cp, where it makes a safe copy, so its .bak is the first operand, the -t after
// it is a file, glued or not, and the last word, the protected source, is the destination, whatever GNU reads in -S's place.
const SAFE_COPY = [`install -S .bak -t out ${P}`, `cp -S .bak -t out ${P}`, `cp -S .bak -tout ${P}`, `cp -vS .bak -tout ${P}`];

const GROUPS = [
  ['is no write: the protected source is only read and the target directory is nobody\'s', SOURCES, null],
  ['writes the protected source, as moving it removes it', MOVED, '.scripts'],
  ['writes the protected folder named as the target directory', FOLDERS, '.scripts'],
  ['writes the protected destination operand, as -T takes no value', AFTER_T, '.scripts'],
  ['is no write: the folder glued to -t is nobody\'s and the protected source is only read', GLUED_SOURCES, null],
  ['writes the protected folder glued to -t', GLUED_FOLDERS, '.scripts'],
  ['writes the protected last operand, as the t after -m is part of the mode', MODE_VALUE, '.scripts'],
  ['is no write in the Bash tool: GNU reads -path as the flags -p, -a, and -t h, so the folder is h', GNU_FLAGS, null],
  ['writes the protected last word, as BSD takes a target option after the first operand for a file', AFTER_OPERAND, '.scripts'],
  ['is no write: the value of the option before -t is no operand and the folder is nobody\'s', VALUE_BEFORE_T, null],
  ['writes the protected last word, as -S of BSD install and macOS cp takes no value', SAFE_COPY, '.scripts'],
  ['writes the protected last word, as macOS install options such as -B, -D, -l, -M, and -T take a value of their own', BSD_INSTALL, '.scripts'],
  ['writes the protected last word, as BSD gives the -t word to the macOS install option before it that has no value yet', PENDING_VALUE, '.scripts'],
];

// In PowerShell, cp, copy, and mv are Copy-Item and Move-Item, whose parameters are whole words, and the writes are the same
// whatever their spelling: a lowercase -path or -filter is no group of flags such as -p -a -t h, so no folder is glued to a t
// in it and the last operand is still the destination; -Fo and -Verbo, which abbreviate the switches -Force and -Verbose,
// end in an o without taking a value, so the -Destination after them is still the folder.
const CMDLETS = [
  ['a lowercase parameter is no group of flags', [`cp -path a ${P}`, `cp -filter * a ${P}`, `copy -path a ${P}`, `mv -path a ${P}`]],
  ['an abbreviated switch takes no value', [`Copy-Item -Fo -Destination ${P} a`, `Copy-Item -Verbo -Destination ${P} a`, `cp -Fo -Destination ${P} a`]],
  ['the Destination parameter may be abbreviated, in any case, and take its value after a colon',
    [`Copy-Item a -Destination:${P}`, `Copy-Item a -Dest ${P}`, `Copy-Item a -dest:${P}`]],
];

const run = (command, repo, readings = [false]) => shellWrites(command, { readings, cwd: repo.dir, root: repo.dir, paths: PROTECTED });

// Codex on Windows starts the hook with --powershell, which adds the cmdlet reading of cp, whose last operand is the
// destination unless -Dest or -Destination names it (an accepted limit, .readme/92-agent-hooks.md), so a cp that ends in
// the protected path writes it there, whatever GNU reads.
const cmdletDestination = (client, command) => client === 'codex' && WINDOWS && command.startsWith('cp ') && command.endsWith(` ${P}`);

for (const [what, commands, path] of GROUPS) {
  for (const command of commands) {
    test(`"${command}" ${what}`, (t) => assert.equal(run(command, project(t)), path, command));
    // Claude Code asks, with the reason on stdout and exit status 0; Codex cannot ask, so its --deny hook rejects with status 2 and the reason on stderr.
    for (const client of ['claude', 'codex']) {
      const stopped = path === null && cmdletDestination(client, command) ? '.scripts' : path;
      test(`${client}: the protected-paths hook ${stopped === null ? `lets "${command}" through` : `stops "${command}"`}`, (t) => {
        const result = before(client, project(t), command);
        if (stopped === null) silent(result, command);
        else assert.match(reason(client, result, command), MESSAGE(stopped), command);
      });
    }
  }
}

for (const [what, commands] of CMDLETS) {
  for (const command of commands) {
    test(`PowerShell: "${command}" writes the protected destination, as ${what}`, (t) => {
      assert.equal(run(command, project(t), [true]), '.scripts', command);
    });
    test(`claude: the PowerShell tool stops "${command}"`, (t) => {
      assert.match(reason('claude', before('claude', project(t), command, { tool_name: 'PowerShell' }), command), MESSAGE('.scripts'), command);
    });
  }
}
