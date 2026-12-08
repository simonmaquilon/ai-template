// The observation mark of the agent-operated browser: browser.mjs writes it after a capture and after each command of
// OBSERVING that ends with success, and check-observation.mjs compares its modification time with the surface files a
// turn changed. The launcher runs unconfined and a confined command can write .temp/, so the mark is written through no
// symbolic link. This file imports nothing of the repository, so that a test fixture copying the browser*.mjs files
// gets it too.

import { closeSync, constants, lstatSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { join } from 'node:path';

export const OBSERVED_FILE = '.temp/playwright-cli/.observed';

// The commands that show the page as it is, so that a success of one is an observation; a close, a click or an edit of
// the session's state is not.
export const OBSERVING = new Set(['goto', 'reload', 'snapshot', 'screenshot', 'find', 'eval', 'pdf']);

const isLink = (path) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink();

// Writes the current time as an ISO date in the mark of the repository at `root`, creating its folders and replacing an
// earlier mark. A failure only warns on stderr: the command it follows already succeeded, and the Stop hook then
// reports the surface as not observed.
export function recordObservation(root) {
  try {
    const file = join(root, ...OBSERVED_FILE.split('/'));
    const folders = ['.temp', '.temp/playwright-cli'].map((folder) => join(root, ...folder.split('/')));
    for (const folder of folders) {
      if (isLink(folder)) throw new Error(`${folder} is a symbolic link`);
      mkdirSync(folder, { recursive: true });
    }
    // Where the system has no O_NOFOLLOW, as on Windows, the check of the file itself stands in for it.
    if (constants.O_NOFOLLOW === undefined && isLink(file)) throw new Error(`${file} is a symbolic link`);
    const fd = openSync(file, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0));
    try {
      writeSync(fd, new Date().toISOString());
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    console.error(`browser: cannot record the observation mark ${OBSERVED_FILE}: ${error.message}`);
  }
}
