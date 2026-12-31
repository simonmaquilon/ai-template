// A git on PATH that answers or damages as another git does, so a test of prompt-plan's patch scripts means the same with
// any git, and fs calls of those scripts that fail or do nothing.

import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { run } from './support.mjs';

// The environment that puts first on PATH a git that runs these shell lines and then, unless they exit, the real one,
// which $REAL names. It stays in .temp, which version control ignores, so no snapshot reads it.
export function gitThat(repo, lines) {
  const real = run('/bin/sh', ['-c', 'command -v git']).stdout.trim();
  const bin = join(repo.dir, '.temp', 'shim');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nREAL='${real}'\n${lines}\nexec "$REAL" "$@"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  return { PATH: `${bin}${delimiter}${process.env.PATH}` };
}

// After an apply that writes, runs the shell commands of PPL_AFTER at the root; without them does what git 2.47.3 does
// with apply -R: each link or executable the patch deletes comes back as a plain file with the mode the umask gives one,
// a link holding its target's text as the filters of its path write it. Names are read as git lists them, byte for byte.
const DAMAGE = `import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, lstatSync, readFileSync, readlinkSync, unlinkSync, writeFileSync } from 'node:fs';
const [real, ...args] = process.argv.slice(2);
const written = spawnSync(real, args, { stdio: 'inherit' });
if (written.status !== 0) process.exit(written.status ?? 1);
const note = (line) => appendFileSync(process.env.PPL_LOG, line + '\\n');
const git = (rest, input) => spawnSync(real, rest, { input }).stdout;
const names = (rest, input) => git(['apply', '--numstat', '-z', ...rest], input).toString('latin1').split('\\0').filter(Boolean)
  .map((record) => record.split('\\t').slice(2).join('\\t'));
if (process.env.PPL_AFTER) note('after ' + spawnSync('/bin/sh', ['-ec', process.env.PPL_AFTER]).status);
else if (args.includes('-R')) {
  const deleted = readFileSync(args.at(-1), 'latin1').split(/^diff --git /m).slice(1)
    .filter((part) => /^deleted file mode (?:120000|100755)$/m.test(part))
    .flatMap((part) => names([], Buffer.from('diff --git ' + part, 'latin1')));
  const listed = names(args.slice(args.indexOf('apply') + 1));
  for (const path of deleted.filter((name) => listed.includes(name))) {
    const at = Buffer.from(path, 'latin1');
    const stat = lstatSync(at, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) {
      const id = git(['hash-object', '-w', '--stdin'], readlinkSync(at, { encoding: 'buffer' })).toString().trim();
      unlinkSync(at);
      writeFileSync(at, git(['cat-file', '--filters', '--path=' + path, id]));
    }
    if (stat) {
      chmodSync(at, 0o666 & ~process.umask());
      note('lost ' + path);
    }
  }
}
`;
export function damaging(repo, after = '') {
  const script = join(repo.dir, '.temp', 'shim', 'damage.mjs');
  // Only an apply that writes the working tree: --cached writes an index alone, and --check nothing.
  const env = gitThat(repo, `writes=''
case " $* " in
  *" --cached "*|*" --check "*) ;;
  *" apply "*) writes=1 ;;
esac
[ -z "$writes" ] || { unset NODE_OPTIONS; exec '${process.execPath}' '${script}' "$REAL" "$@"; }`);
  writeFileSync(script, DAMAGE);
  return { ...env, PPL_LOG: join(repo.dir, '.temp', 'shim', 'log'), PPL_AFTER: after };
}
export function log(repo) {
  try {
    return readFileSync(join(repo.dir, '.temp', 'shim', 'log'), 'utf8').split('\n').filter(Boolean);
  } catch {
    return [];
  }
}
export const lost = (repo, ...paths) => {
  for (const path of paths) assert.ok(log(repo).includes(`lost ${path}`), `the simulated git did not damage ${path}`);
};

// The environment that makes these fs functions of the scripts throw, as on a file system that refuses the call, or
// those named in ignore do nothing, as on one that keeps no modes.
export function faulty(repo, { fail = [], ignore = [] }) {
  const file = join(repo.dir, '.temp', 'fault.mjs');
  writeFileSync(file, `import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
for (const name of ${JSON.stringify(fail)}) fs[name] = () => { throw Object.assign(new Error('EPERM: ' + name), { code: 'EPERM' }); };
for (const name of ${JSON.stringify(ignore)}) fs[name] = () => {};
syncBuiltinESMExports();
`);
  return { NODE_OPTIONS: `--import=${pathToFileURL(file).href}` };
}
