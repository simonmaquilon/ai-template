// The system junk files that operating systems and editors leave in folders, as base-name patterns where * stands for any
// run of characters, the test of whether a path holds one, the patterns a .gitignore text lacks, and the path of a folder
// entry. Names match whole and ignoring case, because macOS and Windows file systems do not tell cases apart. Shared by
// check-junk-files.mjs.

export const JUNK_PATTERNS = [
  '.DS_Store', '.AppleDouble', '.LSOverride', '._*', '.Spotlight-V100', '.Trashes', '.fseventsd',
  'Thumbs.db', 'ehthumbs.db', 'Desktop.ini', '$RECYCLE.BIN',
  '.directory', '.Trash-*',
  '*.swp', '*.swo', '*~',
];

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const matchers = JUNK_PATTERNS.map((pattern) => new RegExp(`^${pattern.split('*').map(escape).join('.*')}$`, 'is'));

// Whether any segment of the path, split at either separator, is a junk name.
export function isJunk(path) {
  return path.split(/[\\/]/).some((name) => matchers.some((matcher) => matcher.test(name)));
}

// The patterns that no line of the .gitignore text holds on its own, ignoring case, trailing spaces, and a trailing slash.
export function missingIgnoreRules(text) {
  const lines = new Set(text.split(/\r?\n/).map((line) => line.trimEnd().replace(/\/$/, '').toLowerCase()));
  return JUNK_PATTERNS.filter((pattern) => !lines.has(pattern.toLowerCase()));
}

// The path of the entry as the system resolves it from parent, for the platform separator given: nothing goes between
// them when parent ends with a separator, / or, where the separator is \, either one, or is a Windows drive without
// folder such as C:, because C:\a is the root of that drive and C:a is inside its current folder.
export function childPath(parent, entry, separator) {
  const joined = separator === '\\' ? /(?:[\\/]|^[a-z]:)$/i : /\/$/;
  return parent + (joined.test(parent) ? '' : separator) + entry;
}

// What the check of a repository reports: each tracked path that holds junk, in the order received, then one message per
// pattern the .gitignore text lacks; [] when nothing is found.
export function repositoryFindings(trackedPaths, gitignoreText) {
  return [
    ...trackedPaths.filter((path) => isJunk(path)),
    ...missingIgnoreRules(gitignoreText).map((pattern) => `.gitignore has no rule for the junk pattern ${pattern}`),
  ];
}
