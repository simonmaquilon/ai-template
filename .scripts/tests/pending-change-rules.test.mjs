// Text tests of the rule that records a requested change that stays open in the backlog, and of the template
// maintenance rule that keeps the template's own pending work out of the inherited skeletons. They read repository
// files only, so they start no git and no process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULES = '.agents/instructions/';
const rows = (path) => readFileSync(join(ROOT, path), 'utf8').split('\n');

const OPEN_CHANGE = '- Before ending a turn on a requested change that stays open, with a criterion not verified or awaiting the user\'s own check, record or update its `.docs/backlog.md` item under the identifier its row will take; a defect in delivered behavior goes to `.docs/bugs.md` and a vulnerability to `.docs/security.md` instead.';
const CLOSING = '- Before closing a requested change whose criteria are verified,';
const META_NEW = '- Keep template-maintenance findings, the template\'s own pending work, and the record of the template\'s own changes, out of the primary-reference skeletons that derived projects inherit; report them, or record them in a template-owned register when one is configured.';
const META_OLD = '- Keep template-maintenance findings, and the record of the template\'s own changes, out of the primary-reference skeletons that derived projects inherit; report them, or record them in a template-owned register when one is configured.';

test('02-change-workflow.md has the open requested change rule exactly once', () => {
  const found = rows(`${MODULES}02-change-workflow.md`).filter((line) => line === OPEN_CHANGE);
  assert.equal(found.length, 1);
});

test('02-change-workflow.md puts the open requested change rule right before the closing record rule', () => {
  const all = rows(`${MODULES}02-change-workflow.md`);
  const at = all.indexOf(OPEN_CHANGE);
  assert.ok(at > 0, '02-change-workflow.md lacks the open requested change rule');
  assert.ok(all[at + 1].startsWith(CLOSING), `the next line is "${all[at + 1]}", not the closing record rule`);
  assert.equal(all.filter((line) => line.startsWith(CLOSING)).length, 1, 'the closing record rule stays once');
});

test('01-meta-guidelines.md names the template pending work in the maintenance rule and drops the previous wording', () => {
  const all = rows(`${MODULES}01-meta-guidelines.md`);
  assert.equal(all.filter((line) => line === META_NEW).length, 1);
  assert.ok(!all.includes(META_OLD), 'the previous wording of the rule is gone');
  assert.deepEqual(all.filter((line) => line.startsWith('- Keep template-maintenance findings')), [META_NEW]);
});
