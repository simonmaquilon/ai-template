// Helpers for the command-folding tests, where a shell, a wrapper, or make must be read in every spelling that runs it.
// On macOS and Windows a program runs under any letter case of its name, on macOS also under the letters APFS reads as
// plain ones (path-folding-fixture.mjs), and on any system by its path. The readers only see text, so they answer the
// same on every disk, and no test here skips.

import { KELVIN, LONG_S, ST } from './path-folding-fixture.mjs';

export const SUDO = `${LONG_S}udo`;
export const BASH = `ba${LONG_S}h`;
export const PWSH = `pw${LONG_S}h`;
export const XARGS = `xarg${LONG_S}`;
export const MAKE = `ma${KELVIN}e`;
export const MKTEMP = `m${KELVIN}temp`;
export const STDBUF = `${ST}dbuf`;

// Ways to run a command behind another program, each a function of the command, which holds no double quote.
export const HIDING = [
  (command) => `${BASH} -c "${command}"`, (command) => `/bin/${LONG_S}h -c "${command}"`, (command) => `${PWSH} -Command "${command}"`,
  (command) => `${SUDO} ${command}`, (command) => `SUDO -u root ${command}`, (command) => `/usr/bin/sudo ${command}`,
  (command) => `ENV A=1 ${command}`, (command) => `/usr/bin/env ${command}`, (command) => `${STDBUF} -oL ${command}`,
  (command) => `TIMEOUT -s KILL 5 ${command}`, (command) => `${SUDO} ENV ${BASH} -c "${command}"`,
];

// Words before a command that run nothing of it: names of other programs, and words that only the shell knows, which it
// tells apart by letter case and no system has a program for.
export const NOT_HIDING = ['sudoku', `${SUDO}x`, `${XARGS}x`, `${BASH}ful -c`, 'EXEC', 'EVAL', 'THEN'].map((word) => (command) => `${word} ${command}`);

// The commands of a list that `found` misses, so one failure names them all.
export const missed = (commands, found) => commands.filter((command) => !found(command));
