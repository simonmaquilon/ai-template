// Names that are no UTF-8, of a filter driver or of a file the user marked or only made executable or not: restore,
// revert, and apply treat them as they treat a UTF-8 name. Each case runs with a UTF-8 name too, which the same
// assertions hold for.

import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { WINDOWS, patchPlan, run, startRepo } from './support.mjs';
import { linux, noStack, ok, raw } from './prompt-plan-written-types-fixture.mjs';

// é as one character per byte, as raw() takes a name: in UTF-8, and as it is in Latin-1, with why a file name of those
// bytes would be skipped.
const NAMES = [['UTF-8', '\xc3\xa9', false], ['no UTF-8', '\xe9', linux]];
const WAYS = ['restore', 'revert', 'apply'];
const write = (repo, name, text) => writeFileSync(raw(repo, name), text, 'latin1');
const read = (repo, name) => readFileSync(raw(repo, name), 'latin1');
const commit = (repo) => [['add', '-A'], ['commit', '-q', '-m', 'base']].forEach((args) => ok(repo.git(...args)));

// Records fragment 01, which makes change, and brings it to where way is to run: before its after record for restore,
// after it for revert, and after the revert for apply. Gives back what runs way.
function staged(repo, way, change, env) {
  const { patch } = patchPlan(repo, ['01'], env);
  ok(patch('record', '01', 'before'));
  change();
  if (way !== 'restore') ok(patch('record', '01', 'after'));
  if (way === 'apply') ok(patch('revert', '01'));
  return () => (way === 'restore' ? patch('record', '01', 'restore') : patch(way, '01'));
}

// A filter driver whose name holds é, which redacts the key on the way in. git reads its pattern of driver names as
// characters of the locale, so the scripts run in a UTF-8 one.
for (const [kind, c] of NAMES) {
  for (const way of WAYS) {
    test(`prompt-plan byte names: ${way} refuses what a filter driver with a ${kind} name hides`, { skip: WINDOWS && 'the clean filter needs sed' }, (t) => {
      const repo = startRepo(t);
      const put = (key, name) => write(repo, 'app.env', `key=${key}\nname=${name}\n`);
      put('REDACTED', 'a');
      write(repo, '.gitattributes', `app.env filter=r${c}d\n`);
      appendFileSync(join(repo.dir, '.git', 'config'), `[filter "r${c}d"]\n\tclean = "sed 's/^key=.*/key=REDACTED/'"\n`, 'latin1');
      commit(repo);
      const on = way === 'apply' ? 'REDACTED' : 'secret-123';
      put(on, 'a');
      const go = staged(repo, way, () => {
        put(on, 'b');
        repo.write('kept.txt', 'changed\n');
      }, { LC_ALL: 'C.UTF-8' });
      if (way === 'apply') put('secret-123', 'a');
      const was = [read(repo, 'app.env'), read(repo, 'kept.txt')];
      const result = go();
      assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
      assert.deepEqual([read(repo, 'app.env'), read(repo, 'kept.txt')], was);
      assert.match(result.stderr, /a filter git runs on these files hides bytes they hold now[^\n]*\n {2}app\.env\n?$/);
      noStack(result);
    });
  }
}

// A file the user marked so that git passes over local work in it, which the fragment changes further: the mark and the
// local line stay, and the line of the fragment goes and comes back.
const lines = (first, last) => `${first}\n2\n3\n4\n5\n6\n7\n8\n9\n${last}\n`;
for (const mark of ['assume-unchanged', 'skip-worktree']) {
  for (const [kind, c, skip] of NAMES) {
    for (const way of WAYS) {
      test(`prompt-plan byte names: ${way} keeps local work under ${mark}, ${kind} name`, { skip }, (t) => {
        const repo = startRepo(t);
        const name = `caf${c}.txt`;
        write(repo, name, lines('one', 'ten'));
        commit(repo);
        ok(run('git', ['update-index', `--${mark}`, '-z', '--stdin'], { cwd: repo.dir, input: Buffer.from(`${name}\0`, 'latin1') }));
        write(repo, name, lines('LOCAL', 'ten'));
        const marks = () => repo.git('ls-files', '-v').stdout;
        const was = marks();
        const go = staged(repo, way, () => {
          write(repo, name, lines('LOCAL', 'FRAGMENT'));
          repo.write('kept.txt', 'changed\n');
        });
        // apply starts from a revert that took the line of the fragment out.
        if (way === 'apply') assert.equal(read(repo, name), lines('LOCAL', 'ten'));
        ok(go());
        assert.equal(read(repo, name), lines('LOCAL', way === 'apply' ? 'FRAGMENT' : 'ten'));
        assert.equal(read(repo, 'kept.txt'), way === 'apply' ? 'changed\n' : 'before\n');
        assert.equal(marks(), was);
      });
    }
  }
}

// A change of the mode alone, which gives or takes the execute bit, of a plain file and of one a filter changes that a
// checkout undoes, so that telling what it hides reads an object that the patch of such a change does not name.
const UNDONE = { clean: "sed 's/SITE/site/'", smudge: "sed 's/site/SITE/'" };
for (const [kind, c, skip] of NAMES) {
  for (const [label, filter] of [['a plain', {}], ['a filtered', UNDONE]]) {
    for (const [from, to] of [[0o644, 0o755], [0o755, 0o644]]) {
      for (const way of WAYS) {
        const title = `prompt-plan byte names: ${way} leaves the mode of ${label} file right, ${from.toString(8)} to ${to.toString(8)}, ${kind} name`;
        test(title, { skip: (WINDOWS && 'execute bits need a POSIX file system') || skip }, (t) => {
          const repo = startRepo(t);
          const name = `run${c}.sh`;
          write(repo, name, 'SITE\n');
          chmodSync(raw(repo, name), from);
          write(repo, '.gitattributes', '*.sh filter=site\n');
          Object.entries(filter).forEach(([key, value]) => ok(repo.git('config', `filter.site.${key}`, value)));
          commit(repo);
          const go = staged(repo, way, () => chmodSync(raw(repo, name), to));
          ok(go());
          assert.equal(statSync(raw(repo, name)).mode & 0o100, (way === 'apply' ? to : from) & 0o100);
          assert.equal(read(repo, name), 'SITE\n');
        });
      }
    }
  }
}
