// .readme/90-agent-skills.md (in Spanish) says that the exemption of 07-interface.md, which lets an observation create disposable data, never covers calls to remote
// services, sending an email for one. It reads the paragraphs that name the disposable data, and one sentence of them (the search never crosses a period, a semicolon, or a
// line break) must say "exención nunca cubre" or "exención no cubre", then the remote services, then the email within 60 characters, with no word that reverses the bound
// between "cubre" and the remote services or between those and the email. The mutation tests invert the real sentence in each way they list; each must change the text and make the check fail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const S = String.raw`[^.;\n]`;
const REMOTE = String.raw`(?:servicios?\s+remotos?|llamadas?\s+remotas?)`;
const REVERSAL = String.raw`(?<!\p{L})(?:sí|también|pero|sino|salvo|excepto|excepci[oó]n|aunque|menos|mientras|más|otr\p{L}*|distint\p{L}*|fuera|pued\p{L}*|permit\p{L}*|inclu\p{L}*|cubr\p{L}*|cubiert\p{L}*|abarc\p{L}*)(?!\p{L})`;
const NEVER = new RegExp(String.raw`\bexenci[oó]n\s+(?:nunca|no)\s+cubre\b(?:(?!${REVERSAL})${S}){0,300}?\b${REMOTE}\b(?:(?!${REVERSAL})${S}){0,60}?\bcorreo\b`, 'iu');
const paragraphs = readFileSync(join(ROOT, '.readme', '90-agent-skills.md'), 'utf8').split('\n').filter((line) => /\bdatos\s+desechables\b/i.test(line)).join('\n');

test('90 says that the exemption never covers calls to remote services, such as sending an email', () => {
  assert.notEqual(paragraphs, '', 'no paragraph of 90 names the disposable data');
  assert.ok(NEVER.test(paragraphs), 'no sentence of 90 says that the exemption never covers calls to remote services, such as sending an email');
});

const SENTENCE = /Además, la exención nunca cubre llamadas a servicios remotos.*$/m;
const MUTATIONS = [
  ['"sí cubre"', /\bnunca cubre llamadas/, 'sí cubre llamadas'],
  ['"también cubre"', /\bnunca cubre llamadas/, 'también cubre llamadas'],
  ['"pero sí cubre" after another bound', /\bnunca cubre llamadas/, 'nunca cubre datos, pero sí cubre llamadas'],
  ['"salvo" before the remote services', /\bnunca cubre llamadas/, 'nunca cubre nada salvo llamadas'],
  ['"y cubre" before the remote services', /\bnunca cubre llamadas/, 'nunca cubre datos y cubre llamadas'],
  ['"sino" before the remote services', /\bnunca cubre llamadas/, 'nunca cubre datos, sino llamadas'],
  ['the email as an exception', /como el envío de correo/, 'salvo el envío de correo'],
  ['a period between the bound and the remote services', /\bnunca cubre llamadas/, 'nunca cubre datos. Llamadas'],
  ['the sentence replaced by "no quedan fuera de la exención"', SENTENCE, 'Las llamadas a servicios remotos no quedan fuera de la exención.'],
  ['the same, naming the email', SENTENCE, 'Las llamadas a servicios remotos, como el envío de correo, no quedan fuera de la exención.'],
  ['no mention of the email', /, como el envío de correo/, ''],
];
for (const [what, from, to] of MUTATIONS) {
  test(`mutation: 90 rejects ${what}`, () => {
    const mutated = paragraphs.replace(from, to);
    assert.notEqual(mutated, paragraphs, 'the mutation changed nothing');
    assert.ok(NEVER.test(paragraphs), 'the real text does not pass the check');
    assert.ok(!NEVER.test(mutated), 'the inverted text still passes');
  });
}

// 07-interface.md says the same in its exemption rule, a group of its own because calls to remote services are not "remote data" (07 (E) of instructions-observation-data.test.mjs pins that):
// the exemption never covers remote calls, negated only up to a word that reverses it, and with no exception ("other than", "apart from", "except for"...). Each mutation inverts the real rule.
const negated = (item) => new RegExp(String.raw`\bnever\b(?:\s+(?:covers?|applies to))?(?:(?!\b(?:but|also|except|unless|may|can|allowed?|allows|yet|though|although|while|whereas|does|do|cover\w*|permit\w*|include\w*|appl(?:y|ies|ied|ying)|extend\w*)\b)[^.;]){0,250}(?:` + item + ')', 'i');
const EXC = String.raw`(?:other\s+than|apart\s+from|aside\s+from|save\s+for|except(?:\s+for)?|besides|excluding|beyond)\b[^,.;]{0,40}`;
const CALLS = negated(String.raw`(?<!\b${EXC})(?:\bremote\s+(?:calls?|services?)\b|\bcalls?\s+to\s+(?:the\s+)?remote\b)`);
const D_HEAD = [/\bcreat(e|es|ing|ion)\b/i, /\b(disposable|non-production)\b[^.;]{0,30}\bdata\b|\bdata\b[^.;]{0,30}\b(disposable|non-production)\b/i];
const rules = readFileSync(join(ROOT, '.agents', 'instructions', '07-interface.md'), 'utf8').split('\n').filter((line) => line.startsWith('- ') && D_HEAD.every((concept) => concept.test(line)));
const TARGET = rules[0]?.slice(2) ?? '';

test('07 (R) bounds the exemption: it never covers remote calls, such as calls to remote services', () => {
  assert.ok(rules.length > 0, 'no rule in 07 creates disposable data');
  assert.ok(rules.some((rule) => CALLS.test(rule)), 'no rule in 07 says that the exemption never covers remote calls');
});

const CALLS_MUTATIONS = [
  ['dropping the remote calls', /\bremote calls, /, ''],
  ['"but also" before the remote calls', /\bremote calls, /, 'but also remote calls, '],
  ...['other than', 'other than its', 'apart from', 'except for'].map((how) => [`remote calls as an exception: "${how}"`, /\bremote calls, (effects outside the application and that local data),/, `$1 ${how} remote calls,`]),
];
for (const [what, from, to] of CALLS_MUTATIONS) {
  test(`mutation: 07 rejects ${what}`, () => {
    const mutated = TARGET.replace(from, to);
    assert.notEqual(mutated, TARGET, 'the mutation changed nothing');
    assert.ok(CALLS.test(TARGET), 'the real rule does not pass the check');
    assert.ok(!CALLS.test(mutated), 'the inverted rule still passes');
  });
}
