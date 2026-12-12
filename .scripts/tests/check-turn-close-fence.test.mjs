// The fenced code blocks of the closing-line check of the Stop hook check-turn-close.mjs follow the block rule of
// plan-stop-questions.mjs: a block opens with a run of three or more backticks or tildes after at most three spaces,
// and closes with a run of the same character, at least as long as the opening one, with no info text after it.
// Everything inside a block, including shorter or longer-info fences, is not a line of the message. Nor is a line of an
// HTML comment (<!-- -->), as plan-stop-questions.mjs reads it, following the HTML blocks of type 2 of CommonMark: a
// comment hides lines only when it starts a block, that is, when a line outside a fenced block opens with at most three
// spaces and then <!--. The block ends at the first line, the starting one included, that holds -->, and hides every
// line up to there; a <!-- anywhere else in a line, or inside a fenced block, is plain text, and a fence inside a
// comment opens no block.

import assert from 'node:assert/strict';
import test from 'node:test';
import { makeRepo } from './support.mjs';
import { silent, stop } from './check-turn-close-fixture.mjs';

const input = (last_assistant_message) => ({ session_id: 's1', last_assistant_message });

const VALID = {
  'a four-backtick block holding a three-backtick line': '````\n```\n````\n✅ Done.',
  'a four-backtick block with info holding a three-backtick line': 'Text.\n````md\n```\ncode\n```\n````\n✅ Done.',
  'a four-tilde block holding a three-tilde line': '~~~~\n~~~\n~~~~\n✅ Done.',
  'a block that a line with info text does not close': 'Text.\n```\n```js\n```\n✅ Done.',
  'a block holding a fence of the other character': 'Text.\n```\n~~~\n```\n✅ Done.',
  'a fence indented by three spaces': 'Text.\n   ```\ncode\n   ```\n✅ Done.',
  'a line indented by four spaces, which is not a fence': 'Text.\n    ```\n✅ Done.',
  'a closing line followed by a four-backtick block holding a three-backtick line': '✅ Done.\n````\n```\n````',
  'a closing line followed by a block': '✅ Done.\n```\ncode',
  'a closing line after a tilde block holding a backtick line': 'Text.\n~~~\n```\n~~~\n✅ Done.',
};

const INVALID = {
  'a closing line inside a block whose inner fence has info text': 'All good.\n```\n```js\n✅ Done.\n```',
  'a closing line inside a block whose inner fence is shorter': 'All good.\n````\n```\n✅ Done.\n````',
  'a closing line inside a tilde block whose inner fence is shorter': 'All good.\n~~~~\n~~~\n✅ Done.\n~~~~',
  'a closing line inside a block that a tilde line does not close': 'All good.\n```\n~~~\n✅ Done.\n```',
  'a closing line inside a block that is never closed': 'All good.\n```\n✅ Done.',
};

test('a closing line after a block that holds a shorter fence, a fence with info or one of the other character is read', (t) => {
  const repo = makeRepo(t);
  for (const [name, text] of Object.entries(VALID)) silent(stop(repo, input(text)), `${name}: ${JSON.stringify(text)}`);
});

test('a closing line inside a block that only a long enough fence without info closes does not count', (t) => {
  const repo = makeRepo(t);
  for (const [name, text] of Object.entries(INVALID)) {
    const result = stop(repo, input(text));
    assert.notEqual(result.stdout.trim(), '', `a block was expected for ${name}: ${JSON.stringify(text)}`);
    assert.equal(JSON.parse(result.stdout).decision, 'block', name);
  }
});

const COMMENT_VALID = {
  'a comment holding an unclosed fence before the closing line': 'Text.\n<!--\n```\n-->\n✅ Done.',
  'a comment holding an unclosed tilde fence before the closing line': 'Text.\n<!--\n~~~\n-->\n✅ Done.',
  'a multi-line comment before the closing line, with CRLF line ends': 'All good.\r\n<!--\r\n-->\r\n✅ Done.',
  'a multi-line comment after the closing line, with CRLF line ends': '✅ Done.\r\n<!--\r\nnote\r\n-->',
  'a comment indented by three spaces after the closing line': '✅ Done.\n   <!-- x -->',
  'a one-line comment after the closing line': '✅ Done.\n<!-- x -->',
  'a one-line comment with text after it, after the closing line': '✅ Done.\n<!-- x --> trailing',
  'a multi-line comment after the closing line': '✅ Done.\n<!--\nnote\n-->',
  'a closing line followed by a comment on the same line': '✅ Done. <!-- x -->',
  'a <!-- inside inline code in a line before the closing line': 'Quité el `<!--` suelto.\n✅ Done.',
  'a <!-- in the middle of a line before the closing line': 'Text <!-- x\n✅ Done.',
  'a <!-- inside a fenced block': '```\n<!--\n```\n✅ Done.',
  'a comment that ends on its first line, whose last <!-- opens nothing': 'Text.\n<!-- a --> <!--\n✅ Done.',
};

const COMMENT_INVALID = {
  'a closing line inside a comment that is never closed': 'All good.\n<!--\n✅ Done.',
  'a closing line after a comment start with text, never closed': 'All good.\n<!-- x\n✅ Done.',
  'a closing line inside a multi-line comment': 'All good.\n<!--\n✅ Done.\n-->',
  'a closing line on the last line of a multi-line comment': 'All good.\n<!--\nnote\n✅ Done. -->',
  'a comment start indented by four spaces, which is not a comment': '✅ Done.\n    <!-- x -->',
  'a comment that starts mid-line, which hides nothing': '✅ Done.\nText <!-- x -->',
};

test('a closing line is read around an HTML comment, even when the comment holds a fence', (t) => {
  const repo = makeRepo(t);
  for (const [name, text] of Object.entries(COMMENT_VALID)) silent(stop(repo, input(text)), `${name}: ${JSON.stringify(text)}`);
});

test('a closing line inside an HTML comment does not count', (t) => {
  const repo = makeRepo(t);
  for (const [name, text] of Object.entries(COMMENT_INVALID)) {
    const result = stop(repo, input(text));
    assert.notEqual(result.stdout.trim(), '', `a block was expected for ${name}: ${JSON.stringify(text)}`);
    assert.equal(JSON.parse(result.stdout).decision, 'block', name);
  }
});
