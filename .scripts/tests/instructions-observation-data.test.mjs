// 07-interface.md names the data a criterion needs as part of its state, confirms during discovery that the observation environment can
// provide it, adds the means to create it in the same change when neither the environment nor the application's own interface can, and
// lets disposable data be created without further authorization only when the observation launcher starts the application with its own
// local data, separate from the developer's, bounding that exemption (persistent data other than that local data stays out of it, and so
// does existing data beyond what the creation flow updates or the launcher resets); 08-security-and-data.md keeps its rules on persisted
// data and migrations and does not repeat that one. The 07 rules are pinned by concepts, never by wording: one rule must carry every
// concept of its group, and each bound of the exemption is negated only up to a word that reverses it ("but", "also", "yet", "while",
// "does", "cover…"); the mutation tests claim only the inversions they list. The two 08 rules (F) are pinned by literal phrases.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const rulesOf = (name) => readFileSync(join(ROOT, '.agents', 'instructions', name), 'utf8').split('\n').filter((line) => line.startsWith('- '));
const interfaceRules = rulesOf('07-interface.md');
const dataRules = rulesOf('08-security-and-data.md');

// The concepts the best candidate rule still lacks: empty when one of the candidates carries every concept.
function lacking(candidates, concepts) {
  const misses = candidates.map((text) => concepts.filter((concept) => !concept.test(text)).map(String));
  return misses.reduce((best, miss) => (miss.length < best.length ? miss : best), concepts.map(String));
}
const carries = (rule, group) => group.every((concept) => concept.test(rule));
const negated = (item) => new RegExp(String.raw`\bnever\b(?:\s+(?:covers?|applies to))?(?:(?!\b(?:but|also|except|unless|may|can|allowed?|allows|yet|though|although|while|whereas|does|do|cover\w*|permit\w*|include\w*)\b)[^.;]){0,250}(?:` + item + ')', 'i');
const ADD = String.raw`adds?|includes?|ships?|delivers?`;
const STORE = String.raw`(?:storage|database|datastore)`;

// A: a criterion verified by observing the running application names the data it needs as part of its state.
const A = [
  /criteri(on|a)/i, /running (application|app)\b/i, /\bobserv/i,
  /\bdata state\b|\bstate of (the |its |that )?data\b|\b(needed|required|necessary) data\b|\bdata\b[^.;]{0,30}\b(needs?|requires?|depends? on)\b|\b(needs?|requires?)\b[^.;]{0,30}\bdata\b/i,
  /\b(names?|named|naming|declares?|declared|specif(y|ies)|lists?|states?|stating)\b[^.;]{0,150}\bdata\b|\bdata\b[^.;]{0,100}\b(named|declared|specified|listed|stated)\b/i,
  /\bpart of\b[^.;]{0,20}\bstate\b[^.;]{0,30}\bcriteri(on|a)\b|\bcriteri(on|a)'s?\b[^.;]{0,5}\bstate\b/i,
];
// B: during discovery, before editing, confirm that the observation environment, through its data or the application's interface, can provide it.
const B = [
  /discover/i, /before (the first edit|any edit|editing|the edit|implementing|implementation|the implementation|changing|writing)/i,
  /\b(confirm|verify|check|establish|ensure)\w*/i, /\bobserv/i, /\b(data|state)\b/i, /\b(?:application|app)\b[^.;]{0,30}\binterface\b/i,
  /\benvironment\b[^.;]{0,80}\b(can|could|is able to|will be able to)\b[^.;]{0,20}\b(provide|supply|offer|produce|reach|hold|contain|serve|give)\b/i,
];
// C: when neither the environment nor the application's own interface can provide it, the same change adds the means to create it.
const C = [
  new RegExp(String.raw`\b(?:if|when|where|unless)\b(?:(?!\b(?:${ADD})\b)[^.;]){0,200}\b(?:neither|nor|cannot|can't|can not|unable|not able|lacks?|fails? to|does not|missing|absent|none)\b`, 'i'),
  new RegExp(String.raw`\b(?:if|when|where|unless)\b(?:(?!\b(?:${ADD})\b)[^.;]){0,200}\b(?:application|app)\b[^.;]{0,30}\binterface\b`, 'i'),
  /\bsame change\b|\bwithin the change\b|\bin the change itself\b|\bthis change (adds?|includes?|ships?|delivers?)\b/i,
  /\b(adds?|includes?|ships?|delivers?)\b/i, /\bcreat(e|ing|ion)\b|\bproduc(e|ing)\b|\bprovision|\bpopulat/i, /\bseeds?\b/i, /\bfixtures?\b/i, /\blauncher\b/i,
  /\b(project|repository)'?s?\b[^.;]{0,30}\b(own|seed|fixtures?|launcher|means)\b|\bown (means|seed|fixtures?|launcher)\b|\bproject-declared\b/i,
];
// D: creating disposable non-production data needs no further authorization, only when the observation launcher starts the application
// with its own local data, separate from the developer's, and only through its own interface or the declared seed, fixtures, or launcher command.
const D_HEAD = [/\bcreat(e|es|ing|ion)\b/i, /\b(disposable|non-production)\b[^.;]{0,30}\bdata\b|\bdata\b[^.;]{0,30}\b(disposable|non-production)\b/i];
const D = [
  ...D_HEAD, /\bobservation\b/i,
  /\b(no|not|never|without|nor)\b[^.;]{0,40}\b(further|additional|extra|separate|other|more)\b[^.;]{0,20}\bauthori[sz]ation\b|\bno\b[^.;]{0,15}\bauthori[sz]ation\b/i,
  /\bauthori[sz]ation\b[^.;]{0,25}\b(?:only|solely|exclusively)\b[^.;]{0,100}\b(?:observation|launcher)\b/i,
  /\blauncher\b[^.;]{0,30}\b(?:starts?|launch(?:es)?|boots?)\b|\b(?:started|launched|booted)\b[^.;]{0,20}\bby\b[^.;]{0,30}\blauncher\b/i,
  /\blocal\b/i, /\bown\b[^.;]{0,25}\bdata\b/i, /(?<!\bnot )\b(?:separate|separated|isolated|distinct|apart)\b[^.;]{0,30}\bdeveloper/i,
  /\b(?:only|solely|exclusively)\b[^.;]{0,40}\b(?:through|via|by|with|using)\b[^.;]{0,40}\b(?:application|app)\b[^.;]{0,30}\binterface\b/i,
  /\bseeds?\b/i, /\bfixtures?\b/i, /\blauncher\b[^.;]{0,20}\bcommand\b|\bcommand\b[^.;]{0,30}\blauncher\b/i,
  /\bproject\b[^.;]{0,100}\bdeclare[sd]?\b|\bdeclare[sd]?\b[^.;]{0,100}\bproject\b|\bproject-declared\b/i,
  /\b(?:including|includes?|included)\b[^.;]{0,60}\b(?:this|the same|that|the) change\b[^.;]{0,15}\b(?:adds?|introduces?|ships?|delivers?|provides?)\b|\b(?:including|includes?|included|as well as)\b[^.;]{0,60}\b(?:added|introduced|shipped|delivered|provided)\b[^.;]{0,20}\b(?:this|the same|that|the) change\b/i,
];
// E: the exemption never covers production, shared, or remote data, persistent data other than the launcher's local data, effects outside
// the application and that data, storage writes by other means, or deleting, truncating, or overwriting existing data beyond what
// the creation flow updates or the launcher resets. The remote calls it also bounds are pinned in instructions-observation-remote.test.mjs.
const E = [
  /\bexemption\b[^.;]{0,20}\bnever\b/i, /\bexisting\b[^.;]{0,20}\bdata\b[^.;]{0,100}\b(?:launcher\b[^.;]{0,30}\bresets?|resets?\b[^.;]{0,30}\blauncher)\b/i,
  ...[String.raw`(?<!non-)\bproduction\b`, String.raw`\bshared\b`, String.raw`\bremote\b(?!\s+(?:calls?|services?)\b)`,
    String.raw`\bpersistent data\s+(?:other than|outside of|apart from)\s+(?:that|its own|the launcher's)\s+local data\b`, String.raw`\beffects?\b[^.;]{0,30}\b(?:outside|beyond)\b`,
    String.raw`\bwrit\w+\b[^.;]{0,40}\bdirectly\b[^.;]{0,40}\b${STORE}\b|\bwrit\w+\b[^.;]{0,40}\b${STORE}\b[^.;]{0,30}\b(?:by other means|directly|other than)\b|\b${STORE}\s+writ\w+\b[^.;]{0,30}\bby other means\b`,
    String.raw`\bdelet\w+`, String.raw`\btruncat\w+`, String.raw`\boverwrit\w+`].map(negated),
];
const dRules = interfaceRules.filter((rule) => carries(rule, D_HEAD));

const CHECKS = [
  ['07 (A) names, as part of the state of a criterion verified by observing the running application, the data it needs', interfaceRules, A],
  ['07 (B) confirms during discovery, before editing, that the observation environment, through its data or the application\'s own interface, can provide that data', interfaceRules, B],
  ['07 (C) adds in the same change the means to create the data when neither the environment nor the application\'s own interface can provide it', interfaceRules, C],
  ['07 (D) lets disposable data be created without further authorization only when the observation launcher starts the application with its own local data, and only through the interface or the declared seed, fixtures, or launcher command, those the change adds included', interfaceRules, D],
  ['07 (E) bounds the exemption: it never covers production, shared, or remote data, persistent data other than its own local data, outside effects, storage writes by other means, or deleting, truncating, or overwriting existing data beyond what the creation flow updates or the launcher resets', dRules, E],
  ['07 (D-E) holds both in the same rule', interfaceRules, [...D, ...E]],
];
for (const [title, rules, concepts] of CHECKS) test(title, () => assert.deepEqual(lacking(rules, concepts), [], 'concepts no rule carries'));

test('07 (A-C) carries the three concepts in one rule or in contiguous rules', () => {
  const near = interfaceRules.map((_, i) => interfaceRules.slice(i, i + 3));
  assert.ok(near.some((rules) => [A, B, C].every((group) => lacking(rules, group).length === 0)), 'no three contiguous rules in 07 carry A, B, and C');
});

test('07 (A-E) keeps the rules of A, B, C, and D-E in one contiguous run', () => {
  const groups = [A, B, C, [...D, ...E]];
  const at = interfaceRules.flatMap((rule, i) => (groups.some((group) => carries(rule, group)) ? [i] : []));
  assert.ok(groups.every((group) => interfaceRules.some((rule) => carries(rule, group))), 'a group of A, B, C, or D-E has no rule in 07');
  assert.deepEqual(at.filter((i, k) => k > 0 && i !== at[k - 1] + 1), [], 'rules of those groups that do not follow the previous one');
});

test('08 does not repeat the rule that creates disposable data, which lives in 07', () => {
  const copies = dataRules.filter((rule) => /\bcreat\w*/i.test(rule) && /\b(disposable|non-production|throwaway)\b/i.test(rule));
  assert.deepEqual(copies, [], 'rules in 08 that still create disposable data');
});

// The real rule of D-E, inverted in each way below, must fail the concepts: that proves the bounds are negated for real. Each inversion
// is found by an anchor that any wording of the rule keeps, and must break a concept the rule still carried; with no rule the baseline
// and every mutation fail instead of being skipped.
const TARGET = dRules[0]?.slice(2) ?? '';
const MUTATIONS = [
  ['"but also" after production', /\bnever covers production,/, 'never covers production, but also'],
  ['"and does cover" after production', /\bnever covers production,/, 'never covers production, and does cover'],
  ['"also by" before the writing', /\bstorage writes/, 'also by storage writes'],
  ['"while covering" before the writing', /\bstorage writes/, 'while covering storage writes'],
  ['"but also" before the deletion', /\bor deleting/, 'but also deleting'],
  ['"yet it covers" before the deletion', /\bor deleting/, 'yet it covers deleting'],
  ['a "not" before "separate"', /\bseparate from the developer/, 'not separate from the developer'],
  ['a missing first "only"', /\bauthorization only when/, 'authorization when'],
  ['a missing "only" before the interface', /\band only through/, 'and through'],
  ['a missing "never"', /\bexemption never covers/, 'exemption covers'],
  ['a missing "exemption"', /\bthe exemption never/, 'that never'],
  ['persistent data with no carve-out for its own local data', /\bpersistent data other than that local data\b/, 'persistent data'],
  ['a missing "or the launcher resets"', / or the launcher resets/, ''],
];
const GAPS = lacking([TARGET], [...D, ...E]);
test('mutation: the real rule of D-E carries every concept', () => {
  assert.ok(dRules.length > 0, 'no rule in 07 creates disposable data');
  assert.deepEqual(GAPS, [], 'concepts the rule lacks');
});
for (const [what, from, to] of MUTATIONS) {
  test(`mutation: D-E rejects ${what}`, () => {
    const mutated = TARGET.replace(from, to);
    assert.notEqual(mutated, TARGET, 'the mutation changed nothing');
    assert.ok(lacking([mutated], [...D, ...E]).some((concept) => !GAPS.includes(concept)), 'the inverted rule still passes');
  });
}

// [what the rule says, a pattern that finds it, the concepts it must still carry]
const KEPT = [
  ['never delete, truncate, overwrite, or irreversibly transform persisted data without explicit authorization and a verified recovery path', /irreversibly transform/i,
    [/never/i, /delete/i, /truncate/i, /overwrite/i, /irreversibly transform/i, /persisted data/i, /without explicit authorization/i, /verified recovery path/i]],
  ['validate migrations on synthetic data, apply them only to isolated disposable environments, and to shared ones only with explicit authorization', /validate migrations/i,
    [/synthetic or sanitized data/i, /preconditions/i, /postconditions/i, /counts/i, /invariants/i, /compatibility/i, /recovery/i, /backfills/i,
      /only to isolated[^.;]{0,15}disposable environments/i, /during validation/i, /shared, remote,? or persistent/i, /only with explicit authorization/i, /stopping on failed invariants/i]],
];

for (const [title, anchor, concepts] of KEPT) {
  test(`08 (F) keeps the rule: ${title}`, () => {
    const found = dataRules.filter((line) => anchor.test(line)).join('\n');
    assert.notEqual(found, '', `no rule in 08 matches ${anchor}`);
    assert.deepEqual(concepts.filter((concept) => !concept.test(found)).map(String), [], 'concepts the rule no longer says');
  });
}
