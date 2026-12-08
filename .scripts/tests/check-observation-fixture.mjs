// Helpers for the tests of the Stop hook check-observation.mjs: a repository whose turn began 60 s ago, files with a
// chosen modification time, and readers of what the hook printed.

import assert from 'node:assert/strict';
import { utimesSync } from 'node:fs';
import { join } from 'node:path';
import { startRepo } from './support.mjs';

export const CONFIG = '.playwright/observe.config.json';
export const OBSERVED = '.temp/playwright-cli/.observed';
export const MARKER = '.temp/check-file-length/s1';
export const SURFACES = ['src/**/*.tsx', 'styles/*.css'];
export const ago = (seconds) => new Date(Date.now() - seconds * 1000);

// A repository with committed files, a config with the given text (or none), and a turn that began 60 s ago.
export function turn(t, { config = JSON.stringify({ command: ['node'], surfaces: SURFACES }), files = {} } = {}) {
  const repo = startRepo(t, { 'src/ui/app.tsx': 'a\n', 'styles/site.css': 'a\n', 'README.md': 'a\n', 'src/lib/util.ts': 'a\n',
    ...(config === null ? {} : { [CONFIG]: config }), ...files });
  const input = JSON.stringify({ session_id: 's1' });
  assert.equal(repo.script('check-file-length.mjs', ['--hook', '--turn-start'], input).status, 0);
  touch(repo, MARKER, 60, String(ago(60).getTime()));
  repo.stop = () => {
    const result = repo.script('check-observation.mjs', [], input);
    assert.equal(result.status, 0, `the hook never blocks: ${result.stderr}`);
    return result;
  };
  return repo;
}

// Writes a file and sets its modification time to `seconds` ago.
export function touch(repo, path, seconds, text = String(Math.random())) {
  repo.write(path, text);
  utimesSync(join(repo.dir, path), ago(seconds), ago(seconds));
}

export function message(result) {
  assert.notEqual(result.stdout, '', 'a warning was expected');
  const output = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(output), ['systemMessage']);
  assert.equal(typeof output.systemMessage, 'string');
  return output.systemMessage;
}

export const silent = (result, label) => assert.deepEqual([result.status, result.stdout], [0, ''], label);
