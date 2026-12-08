// Helpers for the observe.mjs tests: a throwaway folder under .temp/ with a copy of the scripts, no git repository (the
// launcher needs none, so these tests also run where git cannot write hooks), an optional .playwright/observe.config.json,
// and a runner that starts `node .scripts/observe.mjs` from that folder, which is both its working directory and its root.

import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT, run } from './support.mjs';

export const LOG = join('.temp', 'observe', 'server.log');
export const CONFIG = '.playwright/observe.config.json';
export const TIMEOUT = 30000;

// A command line for the node that runs the tests, so that no PATH lookup or shell is involved.
export const node = (code, ...args) => [process.execPath, '-e', code, ...args];

// config is an object, raw text, or undefined for no file at all.
export function observeRepo(t, config) {
  mkdirSync(join(ROOT, '.temp'), { recursive: true });
  const dir = mkdtempSync(join(ROOT, '.temp', 'observe-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  mkdirSync(join(dir, '.scripts'));
  for (const entry of readdirSync(join(ROOT, '.scripts'), { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.mjs')) cpSync(join(ROOT, '.scripts', entry.name), join(dir, '.scripts', entry.name));
  }
  const repo = {
    dir,
    write(path, text) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    },
    observe: (args = ['start'], options = {}) => run(process.execPath, [join('.scripts', 'observe.mjs'), ...args],
      { cwd: dir, timeout: TIMEOUT, killSignal: 'SIGKILL', ...options }),
  };
  if (config !== undefined) repo.write(CONFIG, typeof config === 'string' ? config : JSON.stringify(config));
  return repo;
}
