// 09-platform-and-runtime.md has one rule that requires leaving the system junk files that the repository's list names out of every step that packages, copies, or publishes
// files for a build or a delivery, and making that step fail through the repository's check when its output holds one. The wording is free, but one rule (a line that starts
// with "- ") must hold all the concepts together: junk, packaging, copying, publishing, failing, the output, the check, the list, and the delivery. Each mutation removes one
// concept from the real rule, naming it in a line of its own instead, and the check must reject the result. The rule names no tool or script, so it holds no backtick.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const CONCEPTS = [
  ['junk', /\bjunk\b/i],
  ['packaging', /\bpackag\w*/i],
  ['copying', /\bcop(?:y|ies|ied|ying)\b/i],
  ['publishing', /\bpublish\w*/i],
  ['failing', /\bfail\w*/i],
  ['output', /\boutputs?\b/i],
  ['check', /\bcheck\b/i],
  ['list', /\blist\b/i],
  ['delivery', /\bdeliver\w*/i],
];
const covers = (line) => CONCEPTS.every(([, concept]) => concept.test(line));
const accepts = (text) => text.split('\n').some((line) => line.startsWith('- ') && covers(line));
const text = readFileSync(join(ROOT, '.agents', 'instructions', '09-platform-and-runtime.md'), 'utf8');
const rules = text.split('\n').filter((line) => line.startsWith('- ') && covers(line));
const TARGET = rules[0] ?? '';

test('09 has exactly one rule that names the junk, packaging, copying, publishing, failing, the output, the check, the list, and the delivery together', () => {
  assert.equal(rules.length, 1, `${rules.length} rules of 09 name them together`);
});

test('the rule of 09 names no tool or script: it holds no backtick', () => {
  assert.ok(TARGET, 'no rule of 09 names the concepts together');
  assert.ok(!TARGET.includes('`'), TARGET);
});

for (const [name, concept] of CONCEPTS) {
  test(`mutation: 09 rejects the rule without the ${name} concept`, () => {
    assert.ok(accepts(TARGET), 'no rule of 09 passes the check');
    const word = TARGET.match(concept)[0];
    const mutated = TARGET.replace(new RegExp(concept.source, 'gi'), 'thing');
    assert.notEqual(mutated, TARGET, 'the mutation changed nothing');
    assert.ok(!accepts(mutated), 'the rule without the concept still passes');
    assert.ok(!accepts(`${mutated}\n- ${word}`), 'the concept in a line of its own makes the rule pass');
  });
}
