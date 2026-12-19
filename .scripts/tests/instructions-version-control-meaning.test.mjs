// The meaning of the rules of 12-version-control.md as they stand at HEAD 0908036, other than the one that blocks the release
// for findings that fail a derived project and the one about correctable findings, which instructions-release-audit*.test.mjs
// cover: each rule is pinned by the key concepts it carries, so that condensing the wording of the module to make room loses
// none of them. A rule is found by a distinctive pattern, never by its position, and may be reworded, merged, or split as long
// as every concept survives in the lines its pattern finds.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const module12 = readFileSync(join(ROOT, '.agents', 'instructions', '12-version-control.md'), 'utf8');
const rules = module12.split('\n').filter((line) => line.startsWith('- '));
const TEMPLATE = /maintained template/i;

// [what the rule says, a pattern that finds it, the concepts it must still carry]
const MEANING = [
  ['stage only the files of the authorized change, by explicit path, leaving the rest unstaged', /explicit path/i,
    [/only[^.;]*authorized change/i, /explicit path/i, /unrelated/i, /pre-existing/i, /unstaged/i, /bulk-staging/i, /commit-all/i, /ignored files/i, /build or dependency output/i, /local environment files/i]],
  ['cover a path that must stay untracked with ignore rules instead of selective staging', /stay untracked/i,
    [/path that must stay untracked/i, /ignore rules/i, /instead of selective staging/i]],
  ['split unrelated changes into commits that can each be reverted on its own', /separate commits/i,
    [/unrelated changes/i, /separate commits/i, /revert/i, /on its own/i]],
  ['follow the repository message convention, in English, with no attribution', /message convention/i,
    [/repository's message convention/i, /history/i, /English/i, /what changed and why/i, /no attribution/i, /co-author/i, /trailers/i]],
  ['name the change identifier in the message of each commit that delivers a change', /changes\.md/i,
    [/message/i, /commit that delivers a change/i, /or part of one/i, /identifier/i, /\.docs\/changes\.md/i, /\.docs\/backlog\.md/i]],
  ['commit on the branch the user named, or the checked-out one, without switching or creating one', /checked-out branch/i,
    [/branch the user named/i, /checked-out branch/i, /none is named/i, /without switching/i, /creating one/i]],
  ['before committing, verify the staged content, and afterwards report the commit or branch state', /staged content/i,
    [/before committing/i, /verify/i, /staged content/i, /reported change/i, /afterwards/i, /report[^.;]*resulting commit/i, /branch state/i]],
  ['have an agent that wrote none of the changes review the staged lines before a commit of agent-made changes', /compare the staged lines/i,
    [/delegating the commit/i, /able to delegate/i, /wrote none of them/i, /staged lines/i, /read-only/i, /user's request/i, /specification/i, /repository's rules/i,
      /every changed line/i, /revert/i, /rerun the checks/i, /ask the user/i, /no subagents/i, /validation gap/i, /one review serves every commit/i, /while they stay unchanged/i, /reviewed again/i]],
  ['stop an agent given the commit that cannot launch the review, unless a review covered every line', /agent given the commit/i,
    [/given the commit/i, /changes an agent made/i, /cannot launch/i, /review/i, /stops/i, /reports/i, /committing nothing/i, /unless a review covered/i, /every line/i,
      /none of them/i, /changed since/i, /no subagents/i, /validation gap/i]],
  ['hold the released baseline in the template version, raised once per release, with the level of each kind of change', /template-version/i,
    [TEMPLATE, /\.agents\/template-version/i, /released baseline/i, /MAJOR\.MINOR\.PATCH/i, /once per release/i, /never per commit/i, /MAJOR when/i, /derived project/i, /must migrate/i,
      /moved/i, /renamed/i, /removed files/i, /skeletons/i, /another structure/i, /require a workflow/i, /last published version/i, /MINOR when/i, /something compatible/i,
      /derived project[^;]*compatible|compatible to a derived project/i, /PATCH/i, /everything else/i, /fixes/i, /adopted file/i, /only affects/i, /its own rules/i, /only makes explicit/i, /already imposed/i]],
  ['take for a release the highest level among the changes it publishes', /changes it publishes/i,
    [TEMPLATE, /highest level/i, /MAJOR when any/i, /needs a migration/i, /otherwise MINOR/i, /when any adds something compatible/i, /`feat`/i, /otherwise PATCH/i, /documentation/i, /`fix`/i, /`docs`/i, /`chore`/i]],
  ['have an agent in a clean context that wrote none of the changes audit the whole template read-only before the version is raised', /whole template and its configuration/i,
    [TEMPLATE, /before raising/i, /clean context/i, /wrote none of its changes/i, /read-only/i, /`AGENTS\.md`/i, /instruction modules/i, /skills/i, /hooks/i, /declared agents/i,
      /client settings/i, /scripts/i, /documents/i, /tests/i]],
  ['say what the audit weighs, reports, and checks, and the brief that guides it', /weighs/i,
    [/weighs/i, /each component/i, /responsibility/i, /dependencies/i, /hierarchy/i, /interactions/i, /inconsistencies/i, /contradictions/i, /redundancies/i, /ambiguities/i, /overlaps/i,
      /gaps/i, /version proposed/i, /highest level/i, /changes since the last published version/i, /template-CI/i, /brief/i]],
  ['never publish a release with a confirmed finding of the audit unresolved, unless the user explicitly authorizes it', /never publish a release[^.;]*finding/i,
    [TEMPLATE, /confirmed finding/i, /that audit/i, /unresolved/i, /unless the user explicitly authorizes it/i]],
  ['regenerate the manifest in every commit that changes a template-owned file', /template-manifest\.json/i,
    [TEMPLATE, /regenerate/i, /node \.scripts\/template-manifest\.mjs --write/i, /every commit/i, /template-owned file/i, /checks fail/i, /stale/i]],
  ['release by raising the version, regenerating the manifest, freezing the adoption entry, committing, and running the release script', /release\.mjs/i,
    [TEMPLATE, /to release/i, /raise the version/i, /regenerate/i, /manifest/i, /freeze/i, /adoption entry/i, /release has one/i, /template-CI/i, /commit/i,
      /node \.scripts\/release\.mjs/i, /release notes/i, /pushes/i, /waits/i, /automation/i, /only then/i, /tags/i, /bare version/i, /`1\.2\.0`/i,
      /never with a `v` prefix/i, /publishes the release/i, /no automation is active/i, /publishes and says so/i]],
  ['with automation active, never push a release tag or publish a release while the automation of its commit is not green', /never push a release tag/i,
    [TEMPLATE, /with automation active/i, /never push a release tag or publish a release/i, /running/i, /failed/i, /missing/i, /unverified/i, /no run of that commit exists/i,
      /unless the user explicitly authorizes it/i]],
  ['keep the files that only validate the maintained template out of adoption, the manifest, and the version', /only validate the maintained template/i,
    [TEMPLATE, /manifest script lists/i, /never adopted/i, /stay out of the manifest/i, /never change the version/i]],
  ['describe a pull request from its commits, without claiming work or validation that did not happen', /pull request/i,
    [/pull request/i, /commits it contains/i, /what changed/i, /why/i, /how it was validated/i, /without claiming/i, /did not happen/i]],
];

for (const [title, anchor, concepts] of MEANING) {
  test(`12 keeps the rule: ${title}`, () => {
    const found = rules.filter((line) => anchor.test(line)).join('\n');
    assert.notEqual(found, '', `ninguna regla de 12 casa con ${anchor}`);
    assert.deepEqual(concepts.filter((concept) => !concept.test(found)).map(String), [], 'conceptos que la regla ya no dice');
  });
}
