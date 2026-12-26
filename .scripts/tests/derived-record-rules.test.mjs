// What a derived project records goes in a document of its own: the template's documents under .readme/ are sealed for it,
// so no instruction may send its entries to one of them. 13-agent-tooling.md states the rule, and each place that orders an
// entry says it or links to it. Which documents are sealed comes from the lists of template-files.mjs.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ADOPTION, listed, PROJECT_OWNED, TEMPLATE_ONLY } from '../template-files.mjs';
import { ROOT } from './support.mjs';

const lines = (path) => readFileSync(join(ROOT, path), 'utf8').split('\n');
const SEALED = readdirSync(join(ROOT, '.readme')).map((name) => `.readme/${name}`)
  .filter((path) => !listed(PROJECT_OWNED, path) && !listed(TEMPLATE_ONLY, path));
const DERIVED = /derivad|derived/i;
const BELOW_90 = /(por debajo del?|menor(es)? (que|de|a)|inferior(es)? (a|al)|below|under|lower than|less than)\s+`?90\b/i;
const LINKS_13 = /\]\([^)]*13-agent-tooling\.md[^)]*\)/;

const SKILLS = '.readme/90-agent-skills.md';
const SERVERS = '.readme/93-agent-language-servers.md';
const TOOLING = '.agents/skills/start/references/tooling.md';
// Each order to record something: the document that gives it, a few words that find it, and the document it writes to.
const ORDERS = [
  [SKILLS, /security-audit\/LICENSE/, SKILLS],
  [SKILLS, /Ninguna skill de la base declara/, SKILLS],
  [SERVERS, /Añadir o quitar un servidor/, SERVERS],
  [SERVERS, /sección a Binarios/, SERVERS],
  [TOOLING, /permissions table/, SKILLS],
  [TOOLING, /93-agent-language-servers/, SERVERS],
];

// The lines between the headings, of level two or deeper, around a line.
function section(all, at) {
  const heading = (line) => /^#{2,6} /.test(line);
  let start = at;
  while (start > 0 && !heading(all[start])) start--;
  let end = at + 1;
  while (end < all.length && !heading(all[end])) end++;
  return all.slice(start, end);
}

// A document says it in one line of the section, naming the derived project with the prefix or a link to the rule; the
// start skill only runs on a derived project, so there the prefix is enough, or the order citing module 13.
function says(path, all, at) {
  const near = section(all, at);
  if (path === TOOLING) return /`13`/.test(all[at]) || near.some((line) => BELOW_90.test(line) || LINKS_13.test(line));
  return near.some((line) => DERIVED.test(line) && (BELOW_90.test(line) || LINKS_13.test(line)));
}

test('13-agent-tooling.md has a derived project record its tooling in a .readme/ document of its own, with a prefix below 90', () => {
  const rules = lines('.agents/instructions/13-agent-tooling.md')
    .filter((line) => line.startsWith('- ') && DERIVED.test(line) && line.includes('.readme/') && BELOW_90.test(line));
  assert.ok(rules.length > 0, '13-agent-tooling.md has no rule naming a derived project, .readme/, and a prefix below 90');
});

test('every order to record in a sealed .readme/ document says where a derived project records it, or links to the rule', () => {
  const silent = ORDERS.flatMap(([path, words, target]) => {
    assert.ok(SEALED.includes(target), `${target} is sealed`);
    const all = lines(path);
    const found = all.flatMap((line, at) => (words.test(line) ? [at] : []));
    assert.ok(found.length > 0, `${path} no longer has the order found by ${words}`);
    return found.filter((at) => !says(path, all, at)).map((at) => `${path}:${at + 1}`);
  });
  assert.deepEqual(silent, []);
});

test('the adoption document does not present a sealed .readme/ document as one a derived project adapts', () => {
  const bullet = lines(ADOPTION).find((line) => line.startsWith('- `merge` y `review`'));
  assert.ok(bullet, 'the merge and review bullet');
  const adapts = bullet.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚ])/).find((sentence) => /adaptarlo/.test(sentence)) ?? '';
  const linked = SEALED.filter((path) => adapts.includes(`](${path.slice('.readme/'.length)}`));
  assert.deepEqual(BELOW_90.test(bullet) ? [] : linked, []);
});
