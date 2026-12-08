// Reads and validates .playwright/observe.config.json for observe.mjs, which runs its command outside the client
// sandbox, and for check-observation.mjs, which reads its surfaces. The file is protected from confined commands
// (sandbox.filesystem.denyWrite), yet both readers validate strictly and refuse a symbolic link in its place, since
// what it declares is run unconfined. Keys: command (non-empty array of non-empty strings, required to start a run),
// lock ([a-z0-9-]+, default observe), timeoutSeconds (integer 1 to 86400, default 3600), and surfaces (array of
// non-empty globs, default none); any other key is an error.

import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const CONFIG_FILE = '.playwright/observe.config.json';
export const DEFAULT_LOCK = 'observe';
export const DEFAULT_TIMEOUT_SECONDS = 3600;
const KEYS = new Set(['command', 'lock', 'timeoutSeconds', 'surfaces']);
const MAX_TIMEOUT_SECONDS = 86400;

export class ObserveConfigError extends Error {}

const bad = (problem) => new ObserveConfigError(`${CONFIG_FILE} is invalid: ${problem}`);
const isText = (value) => typeof value === 'string' && value !== '';

function validate(config, needCommand) {
  if (config === null || typeof config !== 'object' || Array.isArray(config)) throw bad('it must hold one JSON object');
  const unknown = Object.keys(config).find((key) => !KEYS.has(key));
  if (unknown !== undefined) throw bad(`unknown key ${JSON.stringify(unknown)}`);
  const { command, lock = DEFAULT_LOCK, timeoutSeconds = DEFAULT_TIMEOUT_SECONDS, surfaces = [] } = config;
  if (command === undefined ? needCommand : !Array.isArray(command) || command.length === 0 || !command.every(isText)) {
    throw bad('command must be a non-empty array of non-empty strings');
  }
  if (!isText(lock) || !/^[a-z0-9-]+$/.test(lock)) throw bad('lock must match [a-z0-9-]+');
  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > MAX_TIMEOUT_SECONDS) {
    throw bad(`timeoutSeconds must be an integer from 1 to ${MAX_TIMEOUT_SECONDS}`);
  }
  if (!Array.isArray(surfaces) || !surfaces.every(isText)) throw bad('surfaces must be an array of non-empty strings');
  return { command, lock, timeoutSeconds, surfaces };
}

// The validated configuration of the repository at `root` with its defaults applied, or null when the file does not
// exist; throws ObserveConfigError for anything else wrong with it. With needCommand, a file without command is invalid.
export function readObserveConfig(root, { needCommand = false } = {}) {
  const file = join(root, CONFIG_FILE);
  for (const path of [join(root, '.playwright'), file]) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) throw bad(`${path} is a symbolic link`);
  }
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw bad(`it cannot be read (${error.code ?? error.message})`);
  }
  let config;
  try {
    config = JSON.parse(text);
  } catch {
    throw bad('it is not valid JSON');
  }
  return validate(config, needCommand);
}
