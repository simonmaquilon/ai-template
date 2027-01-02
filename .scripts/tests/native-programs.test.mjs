// A program of this system runs by its path without any shell reading it, so what its bytes say as text is no command: the
// $(MAKE) that GNU make 4.4 holds is not a make call. Its signature alone does not make a file such a program: one that the
// system refuses goes to sh when env, xargs, or make start it, and sh runs its lines. Each test builds its own small files.

import assert from 'node:assert/strict';
import test from 'node:test';
import { isBulk } from '../bulk-staging.mjs';
import { missed } from './command-folding-fixture.mjs';
import { makeRepo } from './support.mjs';

const CPUS = { x64: { linux: 62, darwin: 0x01000007, win32: 0x8664 }, arm64: { linux: 183, darwin: 0x0100000c, win32: 0xaa64 } };
const HOST = process.platform;
const OTHER_ARCH = process.arch === 'x64' ? 'arm64' : 'x64';
const LOADER = { x64: '/lib64/ld-linux-x86-64.so.2', arm64: '/lib/ld-linux-aarch64.so.1' };
// What GNU make 4.4 holds, and a whole command line, which sh reaches when it is given the file.
const TEXT = '\0$(MAKE)\0${MAKE}\0kill\0\ngit add -A\n';

// A buffer of that size with each [offset, bytes in the field, value] written in the given order.
function fields(size, little, list) {
  const bytes = Buffer.alloc(size);
  for (const [at, width, value] of list) bytes[little ? 'writeUIntLE' : 'writeUIntBE'](value, at, width);
  return bytes;
}

const BUILD = {
  // An ELF header, a PT_INTERP and a PT_LOAD program header, and the path of the loader.
  linux: (arch, loader = `${LOADER[arch]}\0`) => Buffer.concat([fields(176, true, [
    [0, 4, 0x464c457f], [4, 1, 2], [5, 1, 1], [6, 1, 1], [16, 2, 3], [18, 2, CPUS[arch].linux], [20, 4, 1], [32, 4, 64], [52, 2, 64], [54, 2, 56], [56, 2, 2],
    [64, 4, 3], [68, 4, 4], [72, 4, 176], [96, 4, loader.length], [104, 4, loader.length], [112, 1, 1], [120, 4, 1], [124, 4, 5], [152, 4, 176], [160, 4, 176], [168, 4, 4096],
  ]), Buffer.from(loader)]),
  // A 64-bit Mach-O header of an executable.
  darwin: (arch) => fields(32, true, [[0, 4, 0xfeedfacf], [4, 4, CPUS[arch].darwin], [12, 4, 2]]),
  // A DOS header that leads to a PE one of an executable, whose mark, 0x0022, is a double quote to a shell; the version of
  // its linker, 14.34, holds another, which closes it.
  win32: (arch) => fields(92, true, [[0, 2, 0x5a4d], [2, 1, 0x90], [4, 1, 3], [60, 4, 64], [64, 2, 0x4550], [68, 2, CPUS[arch].win32], [86, 2, 0x0022], [88, 2, 0x020b], [90, 1, 14], [91, 1, 34]]),
};
// A universal Mach-O file with a program for each processor.
function universal() {
  const slice = (arch) => Buffer.concat([BUILD.darwin(arch), Buffer.alloc(32)]);
  const head = fields(64, false, [[0, 4, 0xcafebabe], [4, 4, 2], ...['x64', 'arm64'].flatMap((arch, i) => [[8 + 20 * i, 4, CPUS[arch].darwin], [16 + 20 * i, 4, 64 + 64 * i], [20 + 20 * i, 4, 64]])]);
  return Buffer.concat([head, slice('x64'), slice('arm64')]);
}
const withText = (bytes, text = TEXT) => Buffer.concat([bytes, Buffer.from(text, 'latin1')]);
// The same program with one field changed.
function broken(bytes, at, width, value) {
  const copy = Buffer.from(bytes);
  copy.writeUIntLE(value, at, width);
  return copy;
}

const PROGRAMS = { program: withText(BUILD[HOST](process.arch)), ...(HOST === 'darwin' ? { universal: withText(universal()) } : {}) };
const READINGS = { POSIX: [false], PowerShell: [true] };

// A repository whose default make target stages in bulk, and the staging guard's answer for a command in it.
function guard(t, files) {
  const repo = makeRepo(t);
  repo.write('Makefile', 'stage:\n\tgit add -A\nsafe:\n\tgit add src/a.ts\n');
  for (const [path, bytes] of Object.entries(files)) repo.write(path, bytes);
  return (command, readings = [false]) => isBulk(command, { readings, cwd: repo.dir });
}

for (const [kind, bytes] of Object.entries(PROGRAMS)) {
  const files = { 'tools/make': bytes, 'tools/env': bytes, 'tools/app': bytes, 'tools/app.exe': bytes };
  for (const [reading, readings] of Object.entries(READINGS)) {
    test(`the text a ${kind} of this system holds is no command when it runs by its path (${reading} reading)`, (t) => {
      const bulk = guard(t, files);
      const free = ['./tools/make safe', './tools/app', './tools/app.exe --help', './tools/env git add src/a.ts', './tools/env ./tools/app', 'cd docs; ./tools/make safe'];
      assert.deepEqual(free.filter((command) => bulk(command, readings)), []);
    });

    test(`what a ${kind} of this system is asked to run is still found (${reading} reading)`, (t) => {
      const bulk = guard(t, files);
      const commands = ['./tools/make stage', './tools/make', './tools/env git add -A', './tools/env ./tools/make stage', './tools/app; git add -A'];
      assert.deepEqual(missed(commands, (command) => bulk(command, readings)), []);
    });
  }

  // dash runs the lines of a program it is given as a script, and PowerShell and cmd go by the extension.
  test(`a ${kind} of this system given to a shell is still read, also after it ran by its path`, (t) => {
    const bulk = guard(t, { ...files, 'tools/app.ps1': bytes, 'tools/app.cmd': bytes, 'tools/app.bat': bytes });
    const commands = ['sh ./tools/app', 'sh tools/app', 'bash ./tools/app', '. ./tools/app', 'source tools/app', './tools/app; sh ./tools/app', './tools/env sh tools/app', './tools/app.cmd', './tools/app.bat'];
    assert.deepEqual(missed(commands, bulk), []);
    assert.equal(bulk('./tools/app.ps1', [true]), true);
  });
}

// Files that env, xargs, or make hand to sh, because the system does not load them.
const line = '\ngit add -A\n';
const DISGUISED = {
  'ELF signature': '\x7fELF', 'ELF signature and NULs': '\x7fELF\x02\x01\x01\0\0\0\0\0', 'Mach-O signature': '\xcf\xfa\xed\xfe', 'Mach-O signature and processor': '\xcf\xfa\xed\xfe\x0c\0\0\x01',
  'universal signature': '\xca\xfe\xba\xbe\0\0\0\x02', 'Java class': '\xca\xfe\xba\xbe\0\0\0\x41', 'MZ signature': 'MZ', 'MZ signature and NULs': 'MZ\x90\0\x03\0\0\0',
  // A portable executable of Cosmopolitan, which is a PE program for Windows and a script for sh.
  'MZ signature that opens a quote': "MZqFpD='\n\0\0\n'", script: '#!/bin/sh', 'script without a first line': '', 'script with a program after it': `#!/bin/sh${line}exit 0\n\x7fELF\x02\x01\x01\0`,
};
const ELF = BUILD.linux(process.arch);
const PE = BUILD.win32(process.arch);
const BROKEN = {
  'ELF of no known type': broken(ELF, 16, 2, 9), 'ELF object file': broken(ELF, 16, 2, 1), 'ELF without program headers': broken(ELF, 56, 2, 0), 'ELF with too many program headers': broken(ELF, 56, 2, 61000),
  // A whole table of headers past one page, which not every kernel accepts, so its lines are still read.
  'ELF with program headers past a page': Buffer.concat([broken(ELF, 56, 2, 74), Buffer.alloc(56 * 74)]),
  'ELF with program headers of another size': broken(ELF, 54, 2, 57), 'ELF with program headers past its end': broken(ELF, 32, 4, 100000), 'ELF with an oversized loader path': broken(ELF, 96, 4, 8192),
  'ELF with an unended loader path': BUILD.linux(process.arch, LOADER[process.arch]),
  // The kernel also refuses a broken property note, of a program without a loader or of a loader that someone made, and sh gets the program.
  'ELF without a loader and with a broken property note': broken(ELF, 64, 4, 0x6474e553),
  'ELF with a loader of its own': BUILD.linux(process.arch, '/tmp/ld.so\0'), 'ELF with a relative loader': BUILD.linux(process.arch, 'tools/ld.so\0'),
  'Mach-O library': broken(BUILD.darwin(process.arch), 12, 4, 6), 'universal file with no program inside': universal().subarray(0, 64), 'PE without its header': broken(PE, 64, 2, 0),
  // The second holds no quote in its mark, so the version of its linker, 14.29, holds none either.
  'PE library': broken(PE, 86, 2, 0x2022), 'PE not marked as executable': broken(broken(PE, 86, 2, 0x0020), 91, 1, 29),
};
const FOREIGN = Object.fromEntries(Object.entries(BUILD).flatMap(([system, build]) => [
  ...(system === HOST ? [] : [[`${system} program`, build(process.arch)]]), [`${system} program for another processor`, build(OTHER_ARCH)],
]));

for (const [kind, set] of Object.entries({ 'a signature before its lines': DISGUISED, 'a program that the system refuses': BROKEN, 'a program of another system or processor': FOREIGN })) {
  test(`a script disguised as ${kind} is still read however it runs`, (t) => {
    const names = Object.keys(set);
    const bulk = guard(t, Object.fromEntries(names.map((name, i) => [`tools/f${i}`, withText(Buffer.from(set[name], 'latin1'), line)])));
    for (const how of ['./tools/%', '/usr/bin/env ./tools/%', 'nice -n 5 ./tools/%', './tools/% arg', 'sh ./tools/%', '. ./tools/%']) {
      assert.deepEqual(names.filter((_, i) => !bulk(how.replace('%', `f${i}`))), [], how);
    }
  });
}

// On another system a PE file is never a program, so this test acts as Windows, in a copy of the module of its own, which
// reads the system when it loads. It changes process.platform, which the tests of this file, one after another, share.
test('acting as Windows, a PE executable is a program, and a library or a file not marked as executable is not', async (t) => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  t.after(() => Object.defineProperty(process, 'platform', platform));
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  const { isNativeProgram } = await import('../native-program.mjs?windows');
  assert.equal(isNativeProgram(withText(PE)), true);
  assert.deepEqual(Object.keys(BROKEN).filter((name) => isNativeProgram(withText(BROKEN[name], line))), []);
});
