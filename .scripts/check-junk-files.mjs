#!/usr/bin/env node
// Reports the system junk files that junk-files.mjs names, one path per line on stdout, and exits 1 when it finds any.
// With paths, it takes each one as the system resolves it, . and .. included, walks it without following symbolic links,
// and reports a junk folder once, without entering it; a path it cannot check, because the system reports an error for
// it or because, given as an argument, it is a symbolic link, with or without trailing separators, is named on stderr
// with the reason and exits 2, while a link met inside a walk is not followed and counts only by its own name. Without
// arguments, whatever the directory it starts in, it checks the files this repository tracks and that the root
// .gitignore holds a line for every pattern, which it reports as a message naming the pattern. Prints nothing and exits
// 0 when clean. Runs on every supported operating system.

import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, parse, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from './hook-support.mjs';
import { childPath, isJunk, repositoryFindings } from './junk-files.mjs';

const found = [];
let unchecked = false;
// The separators that end a path: / everywhere, and \ as well on Windows.
const TRAILING = sep === '\\' ? /[\\/]+$/ : /\/+$/;

function cannotCheck(path, reason) {
  console.error(`check-junk-files: cannot check ${path}: ${reason}`);
  unchecked = true;
}

// The path without its trailing separators, keeping a root such as / or C:\ whole, and otherwise as given.
function withoutTrailingSeparators(path) {
  const { root } = parse(path);
  return root + path.slice(root.length).replace(TRAILING, '');
}

// Collects the path when its name is junk; otherwise, for a folder, what its entries hold. Every path reaches lstat and
// readdir as given, so both see what the system resolves, and childPath forms each child path without normalizing it.
// A link is never entered, and an argument that is one cannot be checked: lstat follows a link before a trailing
// separator, so that test takes the argument without them.
function scan(path, argument = false) {
  try {
    const stats = lstatSync(path);
    if (argument && lstatSync(withoutTrailingSeparators(path)).isSymbolicLink()) cannotCheck(path, 'a symbolic link, which is not followed');
    else if (isJunk(basename(path))) found.push(path);
    else if (stats.isDirectory()) for (const entry of readdirSync(path)) scan(childPath(path, entry, sep));
  } catch (error) {
    cannotCheck(path, error.code);
  }
}

function scanRepository() {
  process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  const tracked = git(['ls-files', '-z']);
  if (tracked === null) {
    console.error('check-junk-files: git ls-files failed');
    process.exit(2);
  }
  const ignoreText = existsSync('.gitignore') ? readFileSync('.gitignore', 'utf8') : '';
  found.push(...repositoryFindings(tracked.split('\0'), ignoreText));
}

const paths = process.argv.slice(2);
if (paths.length === 0) scanRepository();
else for (const path of paths) scan(path, true);
for (const line of found) console.log(line);
process.exitCode = unchecked ? 2 : found.length > 0 ? 1 : 0;
