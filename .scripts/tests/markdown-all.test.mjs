import assert from 'node:assert/strict';
import { chmodSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT, WINDOWS, makeRepo, run, startRepo } from './support.mjs';

const STAR = 'Unordered list style [Expected: dash; Actual: asterisk]';
const SPACES = 'Trailing spaces [Expected: 0 or 2; Actual: 3]';
const UNAVAILABLE = '--all: not checked; git or this repository is unavailable.\n';
const all = (repo, cwd = repo.dir, env = process.env) =>
  run(process.execPath, [join(repo.dir, '.scripts', 'check-markdown.mjs'), '--all'], { cwd, env });
const lines = (result) => result.stdout.split('\n').filter(Boolean).sort();

test('markdown --all: lints whole every Git-listed regular file that no attribute marks, from any folder', (t) => {
  const repo = startRepo(t, {
    '.gitattributes': 'vendor/** linguist-vendored\ngenerated/** linguist-generated\n',
    '.gitignore': '.temp/\nignored/\n',
    'docs/tracked.md': '# A\n\n* a\n', 'docs/clean.md': '# A\n', 'gone.md': '* a\n', 'old/inner.md': '* a\n',
    'vendor/v.md': '* a\n', 'generated/g.md': '* a\n',
  });
  rmSync(join(repo.dir, 'gone.md'));
  rmSync(join(repo.dir, 'old'), { recursive: true });
  repo.write('old', 'now a file\n');
  repo.write('docs/new.md', '# A\n\nb   \n');
  repo.write('docs/UPPER.MD', '# A\n\n* a\n');
  repo.write('ignored/i.md', '* a\n');
  const expected = [`docs/UPPER.MD:3 [MD004] ${STAR}`, `docs/new.md:3 [MD009] ${SPACES}`, `docs/tracked.md:3 [MD004] ${STAR}`];
  for (const cwd of [repo.dir, join(repo.dir, 'docs')]) {
    const result = all(repo, cwd);
    assert.deepEqual([result.status, lines(result), result.stderr], [1, expected, ''], cwd);
  }
});

test('markdown --all: skips symbolic links, tracked or not, instead of reading what they point to', { skip: WINDOWS && 'symbolic links need a privilege that Windows may not grant' }, (t) => {
  const repo = makeRepo(t);
  const outside = makeRepo(t);
  outside.write('outside.md', '* a\n');
  for (const name of ['link.md', 'tracked-link.md']) symlinkSync(join(outside.dir, 'outside.md'), join(repo.dir, name));
  repo.git('add', 'tracked-link.md');
  const result = all(repo);
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
});

test('markdown --all: a repository without warnings, or without Markdown files, exits 0 and prints nothing', (t) => {
  const repo = makeRepo(t);
  for (const clean of [false, true]) {
    if (clean) repo.write('docs/clean.md', '# A\n');
    const result = all(repo);
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', ''], String(clean));
  }
});

test('markdown --all: exits 2 and checks nothing outside a repository or without git', (t) => {
  const repo = makeRepo(t);
  repo.write('x.md', '* a\n');
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH')), PATH: '' };
  const noGit = all(repo, repo.dir, env);
  rmSync(join(repo.dir, '.git'), { recursive: true, force: true });
  const noRepo = all(repo);
  for (const result of [noGit, noRepo]) assert.deepEqual([result.status, result.stdout, result.stderr], [2, '', UNAVAILABLE]);
});

test('markdown --all: exits 2 for a file it could not read, and 1 when it also printed a warning', { skip: (WINDOWS || process.getuid?.() === 0) && 'permissions mean nothing on Windows, and the superuser reads anywhere' }, (t) => {
  const repo = makeRepo(t);
  repo.write('locked.md', '# A\n');
  repo.write('locked/b.md', '# A\n');
  repo.git('add', 'locked/b.md');
  chmodSync(join(repo.dir, 'locked.md'), 0o000);
  chmodSync(join(repo.dir, 'locked'), 0o000);
  try {
    const locked = all(repo);
    assert.deepEqual([locked.status, locked.stdout, locked.stderr.split('\n').filter(Boolean).sort()],
      [2, '', ['locked.md: not checked; EACCES', 'locked/b.md: not checked; EACCES']]);
    repo.write('warn.md', '# A\n\n* a\n');
    const both = all(repo);
    assert.deepEqual([both.status, both.stdout], [1, `warn.md:3 [MD004] ${STAR}\n`]);
  } finally {
    chmodSync(join(repo.dir, 'locked'), 0o755);
  }
});

test('markdown --all: skips a tracked folder replaced by a symbolic link to a folder outside the repository', { skip: WINDOWS && 'symbolic links need a privilege that Windows may not grant' }, (t) => {
  const repo = startRepo(t, { 'd/a.md': '* a\n' });
  const outside = makeRepo(t);
  outside.write('d/a.md', '* a\n');
  rmSync(join(repo.dir, 'd'), { recursive: true });
  symlinkSync(join(outside.dir, 'd'), join(repo.dir, 'd'));
  const skipped = all(repo);
  assert.deepEqual([skipped.status, skipped.stdout, skipped.stderr], [0, '', '']);
  repo.write('warn.md', '# A\n\n* a\n');
  const linted = all(repo);
  assert.deepEqual([linted.status, linted.stdout, linted.stderr], [1, `warn.md:3 [MD004] ${STAR}\n`, '']);
});

test('markdown --all: checks a template-authored skill marked markdown-structure', (t) => {
  const repo = startRepo(t, {
    '.gitattributes': 'vendor/** linguist-vendored\ngenerated/** linguist-generated\nvendor/own/** markdown-structure\n' +
      'generated/own/** markdown-structure\n',
    'vendor/v.md': '* a\n', 'vendor/own/o.md': '# A\n\n* a\n', 'generated/g.md': '* a\n', 'generated/own/g.md': '# A\n\n* a\n',
  });
  const result = all(repo);
  assert.deepEqual([result.status, lines(result), result.stderr],
    [1, [`generated/own/g.md:3 [MD004] ${STAR}`, `vendor/own/o.md:3 [MD004] ${STAR}`], '']);
});

test('markdown --all: never checks a file marked -markdown-structure', (t) => {
  const repo = startRepo(t, { '.gitattributes': 'plain/** -markdown-structure\n', 'plain/p.md': '* a\n', 'x.md': '# A\n\n* a\n' });
  const result = all(repo);
  assert.deepEqual([result.status, lines(result), result.stderr], [1, [`x.md:3 [MD004] ${STAR}`], '']);
});

test('markdown --all: skips a new skill under .agents/skills without markdown-structure', (t) => {
  const repo = startRepo(t, {
    '.gitattributes': '.agents/skills/** linguist-vendored\n.agents/skills/own/** markdown-structure\n',
    '.agents/skills/new/SKILL.md': '* a\n',
  });
  const result = all(repo);
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
});

// Reads this repository's own .gitattributes, the one the template ships: what the throwaway repositories above set up
// by hand cannot show that the real file marks the template-authored skills.
test('markdown --all: in this repository, checks every Markdown file of each template-authored skill', () => {
  const thirdParty = Object.keys(JSON.parse(readFileSync(join(ROOT, 'skills-lock.json'), 'utf8')).skills);
  const skills = readdirSync(join(ROOT, '.agents', 'skills'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !thirdParty.includes(entry.name)).map((entry) => entry.name).sort();
  assert.ok(skills.length > 0, 'no template-authored skill under .agents/skills');
  const script = "import { repositoryMarkdown } from './.scripts/markdown/files.mjs'; console.log(JSON.stringify(repositoryMarkdown()));";
  const listed = run(process.execPath, ['--input-type=module', '-e', script], { cwd: ROOT });
  assert.equal(listed.status, 0, listed.stderr);
  const checked = new Set(JSON.parse(listed.stdout));
  for (const skill of skills) {
    const folder = `.agents/skills/${skill}`;
    const files = readdirSync(join(ROOT, folder), { recursive: true }).filter((name) => /\.md$/i.test(name))
      .map((name) => `${folder}/${name}`.replaceAll('\\', '/'));
    assert.ok(files.includes(`${folder}/SKILL.md`), `${skill} has no SKILL.md`);
    assert.deepEqual(files.filter((file) => !checked.has(file)), [], `${skill}: Markdown files that --all does not check`);
  }
});
