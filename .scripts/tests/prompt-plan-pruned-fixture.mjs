// Fixtures of the prompt-plan-pruned tests: a before snapshot that only patch/objects holds, the refusal of a restore of
// it, and the answer of git 2.39.5 for a removed tree.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { WINDOWS, patchPlan, startRepo } from './support.mjs';
import { noStack, ok } from './prompt-plan-written-types-fixture.mjs';

export const script = WINDOWS && 'the git that answers as another version is a shell script';
export const unreadable = (WINDOWS || process.getuid?.() === 0) && 'needs a file or folder its owner cannot read';
export const REASON = /is empty|is corrupt|inflate: data stream error|unable to unpack|Permission denied/;

// A before record whose tree only patch/objects holds, and then a change that a restore would undo.
export function recorded(t) {
  const repo = startRepo(t);
  const { plan, patch } = patchPlan(repo, ['01']);
  repo.write('kept.txt', 'dirty\n');
  ok(patch('record', '01', 'before'));
  const tree = readFileSync(join(plan, 'patch', '01.before'), 'utf8').split('\n')[0];
  const object = join(plan, 'patch', 'objects', tree.slice(0, 2), tree.slice(2));
  assert.ok(existsSync(object), 'the before tree is not loose in patch/objects');
  repo.write('kept.txt', 'changed\n');
  return { repo, plan, tree, object };
}
// Takes away, wherever it is loose, the tree fragment 01's record names on each of these sides, before or after.
export function prune({ repo, plan }, sides) {
  const state = JSON.parse(readFileSync(join(plan, 'patch', '01.state'), 'utf8'));
  for (const id of sides.map((side) => state[`${side}Tree`])) {
    const found = [join(repo.dir, '.git'), join(plan, 'patch')].map((store) => join(store, 'objects', id.slice(0, 2), id.slice(2))).filter(existsSync);
    assert.ok(found.length, `${id} is not loose`);
    for (const object of found) rmSync(object);
  }
}
// Refused by name, for the given reason, with nothing written; the folder's random name is no part of what is matched.
export function refused(result, { repo, tree }, reason) {
  const said = result.stderr.replaceAll(repo.dir, '<repo>');
  assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
  assert.match(said, new RegExp(`Fragment 01's before snapshot ${tree}`));
  assert.match(said, reason);
  noStack(result);
  assert.equal(readFileSync(join(repo.dir, 'kept.txt'), 'utf8'), 'changed\n');
  return said;
}
// git 2.47.3 for an object it cannot reach: it lists it as missing and says nothing else.
export const silentlyMissing = (tree) => `case " $* " in
  *" rev-list "*"--missing=print"*" ${tree} "*) echo '?${tree}'; exit 0 ;;
esac`;
// git 2.39.5: exit 128, after whatever else it says, such as the trace GIT_TRACE asks for. It does not translate "bad
// object"; the translated line stands for a git that would, so that what reads the answer keeps asking with LC_ALL=C.
export const badObject = (tree) => `case " $* " in
  *" rev-list "*" ${tree} "*)
    case "$GIT_TRACE" in ''|0|false) ;; *) echo '00:00:00.000000 git.c:460 trace: built-in: git rev-list ${tree}' >&2 ;; esac
    if [ "$LC_ALL" = C ]; then echo 'fatal: bad object ${tree}' >&2; else echo 'fatal: objeto incorrecto ${tree}' >&2; fi
    exit 128 ;;
esac`;
