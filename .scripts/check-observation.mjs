#!/usr/bin/env node
// Stop hook that warns the user, when a turn closes, that a web surface the agent changed was not observed
// (07-interface.md). It never blocks: it always exits 0 and, at most, prints a systemMessage, which the client shows to
// the person and not to the model. The surfaces are the globs of .playwright/observe.config.json
// (observe-config.mjs), over paths relative to the repository root with forward slashes: `*` stands for any characters
// inside one segment and `**` for any number of segments, none included. The files this turn changed are those that
// differ from HEAD, untracked ones included, with a modification time after the turn marker of check-file-length.mjs
// (.temp/check-file-length/<session_id>); a deleted file has the modification time of its closest existing folder, so
// it counts in a turn that created, deleted or renamed an entry of that folder. When any matches and the observation mark of browser-observed.mjs is
// missing or older than the newest of them, it warns, naming up to five. Without a configuration, without surfaces or
// without a turn marker it says nothing, and an invalid configuration is warned about. Node's path.matchesGlob is not used: it is stable only from Node 24.8, and
// the repository fixes no minimum Node version.

import { existsSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { OBSERVED_FILE } from './browser-observed.mjs';
import { enterRepositoryRoot, git, readHookInput } from './hook-support.mjs';
import { ObserveConfigError, readObserveConfig } from './observe-config.mjs';

const MARKERS = '.temp/check-file-length';
const NAMED = 5;

const escape = (text) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

// A regular expression for a glob: `**` as a whole segment matches any number of segments, `*` any run of characters
// that is not a slash.
function globRegExp(glob) {
  const segments = glob.split('/');
  const body = segments.map((segment, i) => {
    if (segment === '**') return i === segments.length - 1 ? '.*' : '(?:[^/]+/)*';
    return escape(segment).replaceAll('*', '[^/]*') + (i === segments.length - 1 ? '' : '/');
  }).join('');
  return new RegExp(`^${body}$`);
}

// Paths that differ from HEAD (a rename as a deletion and an addition), or every indexed file before a first commit,
// plus untracked files, which .gitignore leaves out, and every submodule whose repository is on disk: whether one has
// changes git tells only by running git status there, which can start the programs its own configuration names, so its
// folder's time alone counts. One that is not, as where a sparse checkout leaves it out, counts only if the diff holds it.
function changedPaths() {
  const diff = git(['diff', '--name-only', '--no-renames', '--ignore-submodules=dirty', '-z', 'HEAD']) ?? git(['ls-files', '-z']) ?? '';
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']) ?? '';
  const submodules = (git(['ls-files', '--stage', '-z']) ?? '').split('\0').filter((entry) => entry.startsWith('160000 '))
    .map((entry) => entry.slice(entry.indexOf('\t') + 1)).filter((path) => existsSync(join(path, '.git')));
  return [...new Set([...`${diff}\0${untracked}`.split('\0').filter(Boolean), ...submodules])];
}

const mtime = (path) => statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? null;

// The time of a file that is gone: the modification time of the closest folder above it that exists, up to the root.
function folderTime(root, path) {
  for (let folder = posix.dirname(path); ; folder = posix.dirname(folder)) {
    const time = mtime(join(root, folder));
    if (time !== null) return time;
  }
}

function warning(root, surfaces, since) {
  const patterns = surfaces.map(globRegExp);
  // [path, time]: the file's own modification time, or its closest folder's for a deleted one; only those of this turn.
  const touched = changedPaths()
    .filter((path) => patterns.some((pattern) => pattern.test(path)))
    .map((path) => [path, mtime(join(root, path)) ?? folderTime(root, path)])
    .filter(([, time]) => time > since)
    .sort((a, b) => b[1] - a[1]);
  if (touched.length === 0) return null;
  const observed = mtime(join(root, OBSERVED_FILE));
  if (observed !== null && observed >= touched[0][1]) return null;
  const names = touched.slice(0, NAMED).map(([path]) => path).join(', ');
  return `Web surface files changed in this turn have no browser observation after their last change: ${names}${touched.length > NAMED ? `, and ${touched.length - NAMED} more` : ''}. `
    + '.agents/instructions/07-interface.md requires the agent to observe it in the running application before closing, stating route, state, '
    + 'and viewport, or to report the gap.';
}

try {
  const input = await readHookInput();
  const root = enterRepositoryRoot();
  if (root) {
    let message = null;
    let config = null;
    try {
      config = readObserveConfig(root);
    } catch (error) {
      if (!(error instanceof ObserveConfigError)) throw error;
      message = `check-observation: ${error.message}, so no surface was checked.`;
    }
    const session = String(input.session_id ?? '').replace(/[^\w-]/g, '_');
    const marker = session ? join(root, MARKERS, session) : null;
    if (config?.surfaces.length > 0 && marker && existsSync(marker)) message = warning(root, config.surfaces, mtime(marker));
    if (message) console.log(JSON.stringify({ systemMessage: message }));
  }
} catch {
  // A hook that fails must never stop the agent.
}
process.exit(0);
