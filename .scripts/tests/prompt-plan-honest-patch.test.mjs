// Where the patch is what is damaged, apply and revert say so and do not blame the working tree; where the working tree
// is what stands in the way of a sound patch, they keep saying that.

import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchPlan, startRepo } from './support.mjs';
import { gitThat } from './prompt-plan-git-fixture.mjs';
import { script as shim } from './prompt-plan-pruned-fixture.mjs';
import { from, noStack, ok, tree } from './prompt-plan-written-types-fixture.mjs';

const LINES = Array.from({ length: 30 }, (_, i) => `line ${i + 1}\n`);
const EDITED = LINES.map((line, i) => (i === 1 || i === 27 ? `edited ${line}` : line)).join('');

// A fragment that gives z.txt two hunks, or z.bin other bytes.
function fragment(t, name, was, is) {
  const repo = startRepo(t, { [name]: was });
  const made = { repo, ...patchPlan(repo, ['01']) };
  ok(made.patch('record', '01', 'before'));
  repo.write(name, is);
  ok(made.patch('record', '01', 'after'));
  made.file = join(made.plan, 'patch', '01.patch');
  return made;
}
const text = (t) => fragment(t, 'z.txt', LINES.join(''), EDITED);
const binary = (t) => fragment(t, 'z.bin', '\0one\0', '\0two\0two\0');
const rewrite = (change) => ({ file }) => {
  const whole = readFileSync(file, 'latin1');
  const damaged = change(whole);
  assert.notEqual(damaged, whole, 'the patch was not damaged');
  writeFileSync(file, damaged, 'latin1');
};
// The patch up to the end of the block forward, and then as much of the block back as more takes.
const binaryCut = (more) => rewrite((whole) => {
  const end = whole.indexOf('\n\n', whole.indexOf('\nGIT binary patch\n') + 1) + 2;
  return whole.slice(0, end + more(whole.slice(end)));
});
const DAMAGE = [
  ['lost its last hunk', text, rewrite((whole) => whole.slice(0, whole.lastIndexOf('\n@@ ') + 1))],
  ['is cut inside a hunk', text, rewrite((whole) => whole.slice(0, whole.indexOf('\n+edited line 28') + 3))],
  ['holds a line other than the record', text, rewrite((whole) => whole.replace('+edited line 2\n', '+another line 2\n'))],
  ['holds a context line the files lack', text, rewrite((whole) => whole.replace('\n line 3\n', '\n line three\n'))],
  ['is missing', text, ({ file }) => rmSync(file)],
  ['lost its block back', binary, binaryCut(() => 0)],
  ['is cut inside its block back', binary, binaryCut((rest) => rest.indexOf('\n') + 1)],
];
const state = (repo) => [tree(repo.dir), repo.git('ls-files', '-z', '-v', '--stage').stdout];

function refused(made, script, env) {
  const held = state(made.repo);
  const result = env ? from(made.repo, '.', env, script, '01') : made.patch(script, '01');
  assert.deepEqual(state(made.repo), held, `${result.stdout}${result.stderr}`);
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  noStack(result);
  return result.stderr;
}

for (const script of ['apply', 'revert']) {
  for (const [what, make, damage] of DAMAGE) {
    test(`prompt-plan honest patch: ${script} says that a patch that ${what} is what fails, not the working tree`, (t) => {
      const made = make(t);
      if (script === 'apply') ok(made.patch('revert', '01'));
      damage(made);
      const said = refused(made, script);
      assert.match(said, /^Fragment 01: its patch [^\n]*\b(?:damaged|incomplete|missing|corrupt|cannot be read)\b/);
      assert.doesNotMatch(said, /does not (?:apply to|revert from) the working tree/);
    });
  }
}

// A sound patch and a working tree that holds, untracked, other bytes where the patch creates a file.
const STANDS = [
  ['apply', /^Fragment 01: its patch does not apply to the working tree, so it and the fragments after it stay unapplied:\n[\s\S]*new\.txt: already exists/,
    (made) => {
      made.repo.write('new.txt', 'new\n');
      ok(made.repo.git('add', 'new.txt'));
    }, (made) => ok(made.repo.git('rm', '--cached', '-q', 'new.txt'))],
  ['revert', /^Fragment 01: its patch does not revert from the working tree, so it and the fragments before it stay applied:\n[\s\S]*old\.txt: already exists/,
    (made) => ok(made.repo.git('rm', '-q', 'old.txt')), () => {}],
];
for (const [script, message, change, unstage] of STANDS) {
  test(`prompt-plan honest patch: ${script} keeps blaming the working tree where it stands in the way of a sound patch`, (t) => {
    const repo = startRepo(t, { 'kept.txt': 'before\n', 'old.txt': 'old\n' });
    const made = { repo, ...patchPlan(repo, ['01']) };
    ok(made.patch('record', '01', 'before'));
    change(made);
    ok(made.patch('record', '01', 'after'));
    if (script === 'apply') ok(made.patch('revert', '01'));
    unstage(made);
    repo.write(script === 'apply' ? 'new.txt' : 'old.txt', 'other\n');
    assert.match(refused(made, script), message);
  });
}

// git apply aborts on these headers, and leaves the lock of the temporary index it was writing. A git that answers them with
// an error of its own does not, so one that aborts is also stood in for: what the message must say is the same.
const ABORTS = [
  ['revert', 'deleted file mode', 'daleted file mode', true], ['apply', 'new file mode', 'naw file mode', true],
  ['revert', 'deleted file mode', 'daleted file mode', false], // the fragment only deletes
];
const ABORTING = `case " $* " in *" apply --cached "*)
  [ ! -e "$GIT_INDEX_FILE.lock" ] || { echo "fatal: Unable to create '$GIT_INDEX_FILE.lock': File exists. Another git process seems to be running." >&2; exit 128; }
  : > "$GIT_INDEX_FILE.lock"; kill -ABRT $$ ;;
esac`;
for (const [script, header, misspelled, more] of ABORTS) {
  for (const aborting of [false, true]) {
    const what = `a patch with '${misspelled}'${more ? '' : ' that only deletes'}, with ${aborting ? 'a git that aborts on it' : 'the git at hand'}`;
    test(`prompt-plan honest patch: ${script} blames ${what}, and no other git process`, { skip: aborting && shim }, (t) => {
      const repo = startRepo(t, { 'gone.txt': 'gone\n', 'kept.txt': 'before\n' });
      const made = { repo, ...patchPlan(repo, ['01']) };
      ok(made.patch('record', '01', 'before'));
      rmSync(join(repo.dir, 'gone.txt'));
      if (more) {
        repo.write('kept.txt', 'after\n');
        repo.write('new.txt', 'new\n');
        ok(repo.git('add', 'new.txt'));
      }
      ok(made.patch('record', '01', 'after'));
      if (script === 'apply') ok(made.patch('revert', '01'));
      rewrite((whole) => whole.replace(header, misspelled))({ file: join(made.plan, 'patch', '01.patch') });
      const said = refused(made, script, aborting ? gitThat(repo, ABORTING) : undefined);
      assert.match(said, /^Fragment 01: its patch [^\n]*\b(?:damaged|incomplete|missing|corrupt|cannot be read)\b/);
      assert.doesNotMatch(said, /another git process|index\.lock|working tree/i);
    });
  }
}

// The repository lost the contents the patch starts from, and the file changes while the script reads the patch, so nothing
// holds them any more: that is no fault of the patch.
for (const [script, side, verb] of [['apply', 'before', 'apply to'], ['revert', 'after', 'revert from']]) {
  test(`prompt-plan honest patch: ${script} keeps blaming the working tree where neither it nor the repository holds the contents to patch`, { skip: shim }, (t) => {
    const made = text(t);
    if (script === 'apply') ok(made.patch('revert', '01'));
    const id = JSON.parse(readFileSync(join(made.plan, 'patch', '01.state'), 'utf8')).files['z.txt'][side].split(' ')[1];
    for (const store of [join(made.repo.dir, '.git'), join(made.plan, 'patch')]) rmSync(join(store, 'objects', id.slice(0, 2), id.slice(2)), { force: true });
    const file = join(made.repo.dir, 'z.txt');
    const changing = gitThat(made.repo, `case " $* " in *" apply --cached "*) echo other > '${file}' ;; esac`);
    const result = from(made.repo, '.', changing, script, '01');
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    noStack(result);
    assert.match(result.stderr, new RegExp(`^Fragment 01: its patch does not ${verb} the working tree,`));
    assert.equal(readFileSync(file, 'utf8'), 'other\n');
  });
}
