// Correctable findings of the audit that precedes a release and of the review that precedes a commit: each is fixed and
// checked again before the commit and the release, one stays open only with the user's explicit acceptance, one that cannot
// be tested is still correctable and reported as a validation gap, a note is only for what cannot be corrected then, and the
// verdict of the audit brief has a group of its own for them. Each test names the concepts the rule must carry, in any wording.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const text = (...path) => readFileSync(join(ROOT, ...path), 'utf8');
const module12 = text('.agents', 'instructions', '12-version-control.md');
const rules = module12.split('\n').filter((line) => line.startsWith('- '));
const correctable = rules.filter((line) => /correctable|fixable|can be (?:corrected|fixed)/i.test(line)).join('\n');
const notes = rules.filter((line) => /\bnotes?\b/i.test(line) && !/release notes/.test(line)).join('\n');
const doc = text('.readme', '94-template-ci.md');
const section = doc.slice(doc.indexOf('## Publicar una versión'));
const paragraphs = section.split('\n\n');
const findings = paragraphs.filter((p) => !p.startsWith('>') && /hallazgo/.test(p)).join('\n\n');
const brief = section.split('\n').filter((line) => line.startsWith('>')).map((line) => line.replace(/^>\s?/, '')).join('\n');
// The sentences of a body that match a pattern, each with the one after it, so that a concept stated elsewhere in the
// same paragraph, such as the authorization of the rule about confirmed findings, never counts for the one under test.
const around = (body, pattern) => body.split(/(?<=[.!?])\s+/).flatMap((unit, at, all) => (pattern.test(unit) ? [unit, all[at + 1] ?? ''] : [])).join(' ');
const fixable = around(findings, /corregible/i);
// The names of the concepts whose pattern the body lacks, whatever the case of its first word, so one failure reports every gap at once.
const missing = (body, expected) => Object.entries(expected).filter(([, pattern]) => !new RegExp(pattern.source, 'i').test(body)).map(([name]) => name);
// The text of a group of the verdict: from its label to the next one, or to a fixed length.
const group = (label, next, length = 450) => {
  const from = brief.indexOf(label);
  const to = next ? brief.indexOf(next, from) : -1;
  return from < 0 ? '' : brief.slice(from, to > from ? to : from + length);
};
const CANNOT = /no (?:se )?(?:puede|pueden|pudo|es posible)[^.;]*(?:corregir|probar)|no (?:es|sea|son|sean) (?:corregibles?|probables?)|no corregible|imposible/;
const REASON = /\b(?:con|dando|indicando|exponiendo|y|el|su)\s+(?:su\s+|el\s+)?(?:motivo|razón)\b|\bporque\b|por qué/;
// A note is never for what only cannot be tested: that is correctable, and the missing test is reported as a validation gap.
const UNTESTABLE = /(?:cannot|can ?not|can't|unable|impossible|not possible)[^.;]*(?:test|prov|verif)|untestable|not testable/;
const UNPROVABLE = /no (?:se )?(?:puede|pueden|pudo|es posible)[^.;]*probar|ni (?:probarse|probar|probable)|no probable/;
const UNTESTED = {
  'aunque no se pueda probar': /aunque[^.;]*no (?:se )?(?:pueda|puede|pueden|es posible)[^.;]*probar/,
  'como hueco de validación': /(?:hueco|falta|laguna)s? de validación/,
};

const FIXED_BEFORE_COMMIT = {
  'however minor': /\b(?:minor|trivial|small|slight)\b|no matter how|regardless of|severity/,
  'fixed': /\b(?:fix|fixed|corrected|resolved)\b|\bcorrect\b/,
  'checked again': /re-?(?:audit|review)|\bagain\b|\banew\b/,
  'before the commit': /before[^.;]*\bcommit/,
};
const OPEN_ONLY_ACCEPTED = {
  'the user': /\buser\b/,
  'explicitly': /explicit/,
  'accepts it': /accept|authoriz|approv/,
  'stays open': /\b(?:open|unresolved|unfixed|uncorrected|remains?|left)\b/,
  'only': /\b(?:only|unless|except)\b/,
};

test('C1: a rule of 12 has every correctable finding of the audit or of the review, however minor, fixed and checked again before the commit and the release', () => {
  assert.notEqual(correctable, '', 'falta una regla de 12 sobre los hallazgos correctable (corregibles)');
  assert.deepEqual(missing(correctable, {
    'the finding of the audit': /audit/,
    'the finding of the review': /\breview/,
    ...FIXED_BEFORE_COMMIT,
    'before the release': /before[^.;]*(?:releas|publish|tag)/,
  }), []);
  assert.doesNotMatch(correctable, /\d\d-[\w-]+\.md|\.mjs|`[^`]* [^`]*`|\bnode\b|\bgh\b|\bgit\b/);
});

test('C2: a rule of 12 leaves a correctable finding open only when the user explicitly accepts it', () => {
  assert.notEqual(correctable, '', 'falta una regla de 12 sobre los hallazgos correctable (corregibles)');
  assert.deepEqual(missing(correctable, OPEN_ONLY_ACCEPTED), []);
});

test('C5: a rule of 12 not limited to the maintained template has every correctable finding of the review before a commit, however minor, fixed and reviewed again before it, open only with the user\'s explicit acceptance', () => {
  const general = rules.filter((line) => /correctable|fixable|can be (?:corrected|fixed)/i.test(line) && !/maintained template/i.test(line)).join('\n');
  assert.notEqual(general, '', 'falta una regla de 12 sobre los hallazgos correctable de la revisión previa al commit que no se limite a la plantilla mantenida');
  assert.deepEqual(missing(general, { 'the review': /\breview/, ...FIXED_BEFORE_COMMIT, ...OPEN_ONLY_ACCEPTED }), []);
});

test('C3: a rule of 12 reserves a note for what cannot be corrected at that time, with its reason, never for what can be corrected but not tested, and no longer calls every other observation a note', () => {
  assert.deepEqual(missing(notes, {
    'reserved': /\bonly\b|reserve|exclusively|solely/,
    'cannot be corrected': /(?:cannot|can ?not|can't|unable|impossible|not possible)[^.;]*(?:correct|fix)|uncorrectable|unfixable|not (?:correctable|fixable)/,
    'at that time': /\b(?:at that (?:time|moment|point)|at the time|then|now|yet)\b/,
    'with its reason': /reason|why|because|stating|giving/,
  }), []);
  assert.doesNotMatch(notes, UNTESTABLE, 'a note is not for what only cannot be tested: that is correctable');
  assert.doesNotMatch(module12, /which stay notes|a confirmed note follows/);
});

test('C1: the publishing document has every correctable finding of the audit, however minor, fixed and audited again before the commit and the release, though it cannot be tested', () => {
  assert.notEqual(fixable, '', 'falta en 94 el párrafo de los hallazgos corregibles');
  assert.deepEqual(missing(fixable, {
    'aunque sea menor': /menor|pequeñ|leve|trivial|gravedad|importancia/,
    'se corrige': /corrig|resuelv|resuelt|arregl|subsan/,
    'se vuelve a auditar': /vuelv\w* a (?:auditar|revisar)|nuev\w* (?:auditoría|revisión)|de nuevo|otra vez|reaudit/,
    'antes del commit': /antes d[^.;]*commit/,
    'antes de la release': /antes d[^.;]*(?:release|publicar|publicación|etiquet|tag)/,
    ...UNTESTED,
  }), []);
});

test('C2: the publishing document leaves a correctable finding open only when the user explicitly accepts it', () => {
  assert.notEqual(fixable, '', 'falta en 94 el párrafo de los hallazgos corregibles');
  assert.deepEqual(missing(fixable, {
    'el usuario': /usuario/,
    'de forma explícita': /explícit/,
    'lo acepta': /acept|autoriz|aprob/,
    'queda abierto': /abiert|sin resolver|sin corregir|pendiente|sin arreglar/,
    'solo': /\b(?:solo|sólo|salvo|únicamente|excepto)\b/,
  }), []);
});

test('C3: the publishing document reserves a note for what cannot be corrected at that time, with its reason, never for what can be corrected but not tested, and drops the confirmed note that blocks', () => {
  const noted = around(findings, /\bnotas?\b/i);
  assert.deepEqual(missing(noted, {
    'reservada': /reserv|\b(?:solo|sólo|únicamente)\s+(?:para|lo|las?|los|cuando)\b/,
    'lo que no puede corregirse': CANNOT,
    'en ese momento': /en ese momento|entonces|ahora|todavía|aún/,
    'con su motivo': REASON,
  }), []);
  assert.doesNotMatch(noted, UNPROVABLE, 'una nota no es para lo que solo no puede probarse: eso es corregible');
  assert.doesNotMatch(findings, /una nota confirmada sigue/);
});

test('C4: the verdict of the audit brief separates Bloqueantes, Corregibles and Notas, in that order', () => {
  const order = ['Bloqueantes', 'Corregibles', 'Notas'].map((label) => brief.indexOf(label));
  assert.ok(order.every((at) => at >= 0), `faltan grupos del veredicto en el encargo: posiciones ${order}`);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'los grupos no van en el orden Bloqueantes, Corregibles, Notas');
  assert.match(brief, /\btres (?:grupos|secciones|apartados|categorías|bloques|listas)\b/);
  assert.doesNotMatch(brief, /en dos grupos/);
});

test('C4: the brief defines Corregibles as what can be corrected then even when it cannot be tested, with the validation gap reported, and Notas as only what cannot be corrected then, with its reason', () => {
  const correctables = group('Corregibles', 'Notas');
  assert.match(correctables, /corregir|corrige|corregid|arregl/);
  assert.deepEqual(missing(correctables, UNTESTED), []);
  assert.deepEqual(missing(group('Notas'), { 'lo que no puede corregirse': CANNOT, 'con su motivo': REASON }), []);
  assert.doesNotMatch(group('Notas'), UNPROVABLE, 'una nota no es para lo que solo no puede probarse: eso es corregible');
  assert.doesNotMatch(brief, /todas las demás observaciones/);
});

test('C4: the brief approves the commit only when there are neither Bloqueantes nor Corregibles', () => {
  const approval = around(brief, /Commit aprobado/i);
  assert.notEqual(approval, '', 'falta «Commit aprobado» en el veredicto del encargo');
  assert.deepEqual(missing(approval, {
    'Bloqueantes': /bloqueantes/i,
    'Corregibles': /corregibles/i,
    'ni uno ni otro': /\b(?:ni|sin|ningún|ninguno|ninguna|vac[ií][oa]s?|no (?:haya|hay|quede|queda|queden))\b/i,
  }), []);
});
