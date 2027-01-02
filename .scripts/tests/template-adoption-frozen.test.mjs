// Freezes the published entries of the adoption note: a version that was tagged and released never has its entry
// edited, because a derived project adopts from it. An entry is a list line starting with `- X.Y.Z:` plus the lines
// after it up to the next list item, blank line or heading (the note keeps one line per entry); its text, joined with
// LF, is hashed with sha256 and compared with FROZEN. The notes of unversioned releases, which carry no `- X.Y.Z:`, are
// not covered. A new entry is frozen by adding its hash to FROZEN in the commit that adds the entry.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ADOPTION } from '../template-files.mjs';
import { ROOT } from './support.mjs';

const FROZEN = {
  '9.1.1': '9b567fe8c2c41c7dcda305b14058b5cf53adab85008bd7a0de7af3c69ff54f1b',
  '10.0.0': '9e8d13536a2261398c7c3fcfc55148a910fc45ba6ea7404a001208c7829847e3',
  '11.0.0': '2a6405f851cf3c1898c46f7eb53e8b8b201fe0c8362c08beaf8657a398f51b5c',
  '12.0.0': '6f3ad6ae7fccf65987b662c4fcbd4f6d4383bd12f6fee1eec19cdb5d10a960da',
  '13.0.0': 'b26e8c6398c91de87df6a34e5cdf1383cc8de1c05ba098c6d06394203ca53e57',
  '14.0.0': '412538bcfc28c8460adb9173e690bbf94758726cfe84c99b44b23efb05cf7928',
  '15.0.0': '365df5cffeb81ff76f3172678e23e5bd9ff146869940ac1c484659e81efa7aea',
  '16.0.0': 'c57ffc6b8194bae52c84f59749049699143fd87e5fabf31124ac65ce36419483',
  '17.0.0': '08f153357b2954aa521e615384640fe487bbe7729eb23caa262f6bf2af54eeba',
  '17.0.4': '374b14a5e14f41bba2bac4c01b315a87f1332c5352102f6658542623a0d481eb',
  '18.0.0': 'b5fa2bdb0dd187f13774d0b60086414ca656120fc541bab6aa2182eca62912c1',
  '18.0.1': '1ca92393a25533bf33964cad53c1b7a3ce40a32957708671cd0150c578688449',
  '19.0.0': 'f748d0d3a2a91b315e78a732a21b76425a8d0f22c89b8cbb517b4f93b3ab9bb4',
  '20.0.0': '1918e5fd52c9c280ae2ad7865d188ee0492086c9fdbd0c3ca2836404e7f8764b',
  '20.0.1': 'a6359c81b32ce10eca037a509d34423777d96c0ca22359b8197ffc60a786dd28',
  '21.0.0': '5cedebd0f989878bd3297f6b8da0aa52930643cd8d7b7b30cce6bb6fd896ac1d',
  '22.0.0': '1b2c91e8f7de256fa57c1039e2567e8a8f21dd101de1a66fa59e7b390e54f919',
  '23.0.0': 'c1f314b8b3d19d41ec5737e1311e5e9bd57a0d8dc3520a40d8ac4a9ec8529aa2',
  '24.0.0': '76df08fbe67315124da96c0ef57613e3320833f1baf1f12cbfbfe93eea064988',
  '25.0.0': '800c658c86a9d1d8ff9f7dc15be6546f6b48d7ffa3033be5f1e9e3dfcf1952f3',
  '25.0.1': '8229e6649a0d8b29c16f6f1f410c6997f04baf140ec4345406429cb6eee71ead',
  '25.0.2': '527ef3a5f93eda67a4d325e310d14bf80afe74bbac96df07cd55d4647ad6a69f',
  '25.0.3': '12392a03bd13ac060591ee4b85cd8022eab53ee687559fae8c154019830ef6d1',
  '25.0.4': '1239921d34e324d230ef4820eeabf7527305ece71e8cc909e223a777fc29511c',
};

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// Every `- X.Y.Z:` entry of the note, in file order, as [version, text].
function entries(note) {
  const lines = note.split(/\r?\n/);
  return lines.flatMap((line, start) => {
    const version = /^- (\d+\.\d+\.\d+):/.exec(line)?.[1];
    if (!version) return [];
    let end = start + 1;
    while (end < lines.length && !/^(- |#|\s*$)/.test(lines[end])) end++;
    return [[version, lines.slice(start, end).join('\n')]];
  });
}

// What is wrong between the entries of a note and the hashes frozen for them, one message per version.
function problems(note, frozen) {
  const seen = new Set();
  const found = [];
  for (const [version, text] of entries(note)) {
    const hash = sha256(text);
    if (seen.has(version)) found.push(`The ${version} entry appears twice in the adoption note: each published version has one entry`);
    else if (!Object.hasOwn(frozen, version)) found.push(`The ${version} entry has no hash in FROZEN: freeze a new entry by adding '${version}': '${hash}' to FROZEN in the commit that adds the entry`);
    else if (frozen[version] !== hash) found.push(`The ${version} entry changed: an entry is not edited once its version is published; before publishing it, a correction also updates its hash in FROZEN (frozen sha256 ${frozen[version]}, found ${hash})`);
    seen.add(version);
  }
  for (const line of note.split(/\r?\n/)) {
    if (/^- \d+\.\d+\.\d+(?![\d:])/.test(line)) found.push(`The line '${line}' starts with a version but no colon: version entries are written as \`- X.Y.Z:\` so they can be frozen`);
  }
  for (const version of Object.keys(frozen)) {
    if (!seen.has(version)) found.push(`FROZEN holds ${version}, but the adoption note has no entry for it: published entries are not removed`);
  }
  return found;
}

const note = readFileSync(join(ROOT, ADOPTION), 'utf8');

test('the published entries of the adoption note are the ones frozen, and each frozen version still has its entry', () => {
  assert.deepEqual(problems(note, FROZEN), []);
});

test('an entry of the real note altered by one character, in memory, no longer matches its frozen hash', () => {
  const altered = note.replace('- 15.0.0: cambia', '- 15.0.0: cambio');
  assert.equal(altered.length, note.length);
  assert.notEqual(altered, note);
  const changed = problems(altered, FROZEN).filter((line) => line.includes('15.0.0'));
  assert.equal(changed.length, 1);
  assert.match(changed[0], /The 15\.0\.0 entry changed: an entry is not edited once its version is published; before publishing it, a correction also updates its hash in FROZEN \(/);
  assert.notEqual(sha256(new Map(entries(altered)).get('15.0.0')), sha256(new Map(entries(note)).get('15.0.0')));
});

test('an entry runs to the next list item, blank line or heading, and a line without a version is no entry', () => {
  const text = '- 1.0.0: a\n  more\r\n- other: x\n- 1.0.1: b\n## Heading\n- 1.0.2: c\n\nParagraph\n';
  assert.deepEqual(entries(text), [['1.0.0', '- 1.0.0: a\n  more'], ['1.0.1', '- 1.0.1: b'], ['1.0.2', '- 1.0.2: c']]);
});

test('an entry with no frozen hash is reported with the hash to add, and a frozen version without an entry is reported', () => {
  const text = '- 1.0.0: a\n- 1.0.1: b\n';
  const found = problems(text, { '1.0.0': sha256('- 1.0.0: a') });
  assert.equal(found.length, 1);
  const [added] = found;
  assert.match(added, /The 1\.0\.1 entry has no hash in FROZEN: freeze a new entry by adding '1\.0\.1': '[0-9a-f]{64}' to FROZEN in the commit that adds the entry/);
  assert.ok(added.includes(sha256('- 1.0.1: b')));
  const frozen = { '1.0.0': sha256('- 1.0.0: a'), '1.0.1': sha256('- 1.0.1: b'), '0.9.0': sha256('x') };
  assert.deepEqual(problems(text, frozen), ['FROZEN holds 0.9.0, but the adoption note has no entry for it: published entries are not removed']);
});

test('a second entry for a frozen version is reported, so it cannot hide an edit of the first', () => {
  const text = '- 1.0.0: a\n- 1.0.0: b\n';
  const found = problems(text, { '1.0.0': sha256('- 1.0.0: a') });
  assert.equal(found.length, 1);
  assert.match(found[0], /The 1\.0\.0 entry appears twice in the adoption note/);
});

test('a list line that starts with a version not followed by a colon is reported, because it could not be frozen', () => {
  const found = problems('- 17.0.0 (MAJOR): a\n- 1.0.10: b\n', { '1.0.10': sha256('- 1.0.10: b') });
  assert.equal(found.length, 1);
  assert.match(found[0], /^The line '- 17\.0\.0 \(MAJOR\): a' starts with a version but no colon: version entries are written as `- X\.Y\.Z:` so they can be frozen$/);
});
