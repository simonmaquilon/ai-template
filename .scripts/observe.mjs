#!/usr/bin/env node
// Starts the application an observation of a web surface needs (07-interface.md), the one way an agent does it:
//   node .scripts/observe.mjs start
// It runs the `command` of .playwright/observe.config.json (observe-config.mjs) from the repository root, which is the
// folder above this script, without a shell, under the run lock that run-lock.mjs implements (the lock `lock` names,
// observe by default), with its output in .temp/observe/server.log, whose path it prints on stdout once the command
// starts. It ends with the exit code of the command, kills the command's whole process tree when `timeoutSeconds`
// passes (exit 124), and releases the lock whenever it ends. Every error prints an `observe:` message on stderr: 64 for a
// usage error, a missing or invalid configuration or a symbolic link in the lock folder, before anything runs, and 75
// while another run holds the lock.
// The client sandbox exempts this script because a development server creates sockets that the sandbox denies (it fails
// with `listen EPERM`), so what the configuration declares runs unconfined. A confined command cannot write that file
// (`sandbox.filesystem.denyWrite` of .claude/settings.json), and an edit through the file tools asks for confirmation
// (its `ask` rule for `Edit`). Before it takes the lock it refuses a symbolic link at .temp or .temp/run-locks, which
// acquire would follow from a folder a confined command can write.

import { spawn, spawnSync } from 'node:child_process';
import { closeSync, constants } from 'node:fs';
import { constants as osConstants } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG_FILE, ObserveConfigError, readObserveConfig } from './observe-config.mjs';
import { acquire, commandLine, keepAlive, release } from './run-lock.mjs';
import { inFolder, openRegular } from './safe-fs.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LOCK_FOLDER = '.temp/run-locks';
const LOG_FOLDER = '.temp/observe';
const LOG_NAME = 'server.log';
const USAGE = 64;
const BUSY = 75;
const TIMED_OUT = 124;
const NOT_RUN = 127;
const GRACE_MS = 3000;

function fail(message, code = 1) {
  console.error(`observe: ${message}`);
  process.exit(code);
}

if (process.argv.length !== 3 || process.argv[2] !== 'start') fail('usage: node .scripts/observe.mjs start', USAGE);

let config;
let spec;
try {
  config = readObserveConfig(ROOT, { needCommand: true });
  if (config === null) fail(`${CONFIG_FILE} does not exist; a person declares there the command that starts the application`, USAGE);
  spec = commandLine(config.command[0], config.command.slice(1));
} catch (error) {
  fail(error.message, error instanceof ObserveConfigError || /unsupported/.test(error.message) ? USAGE : 1);
}

// The lock folder is made here, each level only once the one above is known to be the real one, since acquire makes it
// through any link.
let locks;
try {
  locks = inFolder(ROOT, LOCK_FOLDER, true, () => true);
} catch (error) {
  fail(`cannot use ${LOCK_FOLDER}: ${error.message}`, USAGE);
}
if (!locks) fail(`${LOCK_FOLDER} leads through a symbolic link; replace it with a folder`, USAGE);

let taken;
try {
  taken = acquire(config.lock, { command: config.command.join(' ') });
} catch (error) {
  fail(error.message);
}
if (!taken.ok) {
  const { pid, started, command } = taken.holder;
  fail(`the lock ${config.lock} is held by pid ${pid} since ${started}: ${command}`, BUSY);
}
process.on('exit', () => release(taken.lock));
const stopBeat = keepAlive(taken.lock, undefined, () => console.error(`observe: the lock ${config.lock} is no longer this run's, so another run may have started`));

// The log is opened after the lock, so a refused start never truncates the log of the run that holds it, and without
// following a link, since the launcher runs unconfined in a folder a confined command can write.
let log;
try {
  log = inFolder(ROOT, LOG_FOLDER, true, () => openRegular(LOG_NAME, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC));
} catch (error) {
  fail(`cannot open ${LOG_FOLDER}/${LOG_NAME}: ${error.message}`);
}
if (log === undefined) fail(`${LOG_FOLDER} leads through a symbolic link, so no log was written`);

// The command leads its own process group on POSIX and is stopped through taskkill /T on Windows, so what it started goes with it.
const windows = process.platform === 'win32';
const child = spawn(spec.file, spec.args, { cwd: ROOT, stdio: ['ignore', log, log], detached: !windows, windowsHide: true, windowsVerbatimArguments: spec.verbatim });
closeSync(log);
console.log(join(ROOT, LOG_FOLDER, LOG_NAME));

function killTree(signal) {
  if (child.pid === undefined) return;
  if (windows) {
    if (spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).status !== 0) child.kill();
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

let timedOut = false;
let grace;
const deadline = setTimeout(() => {
  timedOut = true;
  console.error(`observe: the command ran for ${config.timeoutSeconds} s, the timeoutSeconds of ${CONFIG_FILE}, so it was stopped`);
  killTree('SIGTERM');
  grace = setTimeout(() => killTree('SIGKILL'), GRACE_MS);
}, config.timeoutSeconds * 1000);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => killTree(signal));

function finish(code) {
  stopBeat();
  clearTimeout(deadline);
  clearTimeout(grace);
  process.exitCode = timedOut ? TIMED_OUT : code;
}

child.on('error', (error) => {
  console.error(`observe: cannot run ${config.command[0]}: ${error.message}`);
  finish(NOT_RUN);
});
child.on('exit', (code, signal) => {
  if (timedOut) killTree('SIGKILL');
  finish(code ?? 128 + (osConstants.signals[signal] ?? 0));
});
