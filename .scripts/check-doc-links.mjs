#!/usr/bin/env node
// Reports documentation references that resolve to nothing, across the
// documentation this repository owns: relative Markdown links, and repository
// paths cited in inline code outside fenced blocks. A cited path is checked only
// when it contains a slash, carries no whitespace, wildcard, or placeholder, is
// neither a URL nor absolute, and starts with an entry of the repository root.
// A numbered file name cited alone, as instructions cite each other, must name
// one of the checked documents; a prefix of two digits, or three without a
// leading zero, followed by a letter tells it apart from a date or a record
// number such as 001 or 0001.
// Missing paths that git ignores are skipped because they may be absent by
// design; without git they cannot be told apart, so no path is reported.
// A published entry of the adoption note is never edited: up to the MAJOR.MINOR.PATCH
// of .agents/template-version, the code-cited paths of each `- X.Y.Z:` entry, which
// ends before the next column-0 list item, heading, or blank line, are not checked, since
// a later release may have retired them; its links are, and without a version all is.
// No cited path under .git/ is checked: git owns it, and a linked worktree's is a file.
// Vendored and generated documentation is excluded because its structure
// belongs upstream. It runs from the repository root whatever directory it
// starts in, prints nothing when it starts in another repository, such as an
// independent project nested in this one, and reports paths with forward
// slashes on every system. An entry that disappears while it is read, as when the
// empty-directory hook runs alongside, counts as absent.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { enterRepositoryRoot, inOtherRepository, toPosix } from './hook-support.mjs';
import { ADOPTION, VERSION_FILE, readText } from './template-files.mjs';

if (!enterRepositoryRoot() && inOtherRepository(process.cwd())) process.exit(0);

const LINK = /\[[^\]]*\]\(\s*(<[^>]*>|[^)\s]+)/g;
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const FENCE = /^\s*(`{3,}|~{3,})/;
const CODE_SPAN = /`([^`]+)`/g;
const NOT_A_PATH = /[\s*[\]<>{}$~|]/;
const CITED_FILE = /^(?:\d{2}|[1-9]\d{2})-[a-z][\w-]*\.md$/;

function ignoreMissing(read, fallback) {
  try {
    return read();
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

function collect(dir, recurse) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const entry of ignoreMissing(() => readdirSync(dir), [])) {
    const path = join(dir, entry);
    const stats = ignoreMissing(() => statSync(path), null);
    if (!stats) continue;
    if (stats.isDirectory()) {
      if (recurse && !entry.startsWith('.')) files.push(...collect(path, true));
    } else if (entry.endsWith('.md')) {
      files.push(path);
    }
  }
  return files;
}

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const ENTRY = /^- (\d+)\.(\d+)\.(\d+):/;
const ENTRY_END = /^(?:(?:[-*+]|\d+[.)])[ \t]|#|\s*$)/;
// Whether a version, as the match of its three numbers, is not later than another.
function upTo(version, limit) {
  const part = [1, 2, 3].find((at) => Number(version[at]) !== Number(limit[at]));
  return !part || Number(version[part]) < Number(limit[part]);
}

// published is the adopted version when the text is the adoption note, or null to exempt nothing.
function citedPaths(text, rootEntries, published) {
  const paths = [];
  let fence = null;
  let exempt = false;
  for (const line of text.split('\n')) {
    if (published) {
      const entry = ENTRY.exec(line);
      if (entry) exempt = fence ? exempt : upTo(entry, published);
      else if (ENTRY_END.test(line)) exempt = false;
    }
    const marker = FENCE.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      continue;
    }
    if (fence || exempt) continue;
    for (const [, span] of line.matchAll(CODE_SPAN)) {
      if (CITED_FILE.test(span)) {
        paths.push(span);
        continue;
      }
      if (!span.includes('/') || NOT_A_PATH.test(span) || EXTERNAL.test(span) || span.startsWith('/')) continue;
      if (rootEntries.has(span.split('/')[0])) paths.push(span);
    }
  }
  return paths;
}

// Returns the ignored subset of paths in a single git call, or null when git
// cannot answer. Exit status 1 only means that no path is ignored.
function ignoredPaths(paths) {
  if (paths.length === 0) return new Set();
  const git = spawnSync('git', ['check-ignore', '-z', '--stdin'], { input: paths.join('\0'), encoding: 'utf8' });
  if (git.status !== 0 && git.status !== 1) return null;
  return new Set(git.stdout.split('\0'));
}

const documents = [
  ...collect('.', false),
  ...collect('.agents/instructions', false),
  ...collect('.docs', false),
  ...collect('.readme', true),
];
const rootEntries = new Set(readdirSync('.').filter((entry) => entry !== '.git'));
const documentNames = new Set(documents.map((document) => basename(document)));

const adopted = VERSION.exec(readText(VERSION_FILE)?.trim() ?? '');
const brokenLinks = [];
const missingPaths = [];
for (const document of documents) {
  const text = readFileSync(document, 'utf8');
  for (const match of text.matchAll(LINK)) {
    const raw = match[1].replace(/^<|>$/g, '');
    const target = raw.split('#')[0];
    if (!target || EXTERNAL.test(raw)) continue;
    const resolved = resolve(dirname(document), decodeURIComponent(target));
    if (!existsSync(resolved)) brokenLinks.push(`${toPosix(document)} -> ${target}`);
  }
  for (const path of citedPaths(text, rootEntries, toPosix(document) === ADOPTION ? adopted : null)) {
    const found = CITED_FILE.test(path) ? documentNames.has(path) : existsSync(path) || existsSync(resolve(dirname(document), path));
    if (!found) missingPaths.push([document, path]);
  }
}

const ignored = ignoredPaths(missingPaths.map(([, path]) => path));
const brokenPaths = ignored
  ? [...new Set(missingPaths.filter(([, path]) => !ignored.has(path)).map(([document, path]) => `${toPosix(document)} -> ${path}`))]
  : [];

if (brokenLinks.length > 0) {
  console.log(`Broken documentation links (04-validation-and-testing.md): ${brokenLinks.join('; ')}`);
}
if (brokenPaths.length > 0) {
  console.log(`Broken documentation paths (04-validation-and-testing.md): ${brokenPaths.join('; ')}`);
}
