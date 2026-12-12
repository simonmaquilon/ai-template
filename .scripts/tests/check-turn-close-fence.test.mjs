// The fenced code blocks of the closing-line check of the Stop hook check-turn-close.mjs follow the block rule of
// plan-stop-questions.mjs: a block opens with a run of three or more backticks or tildes after at most three spaces,
// and closes with a run of the same character, at least as long as the opening one, with no info text after it.
// Everything inside a block, including shorter or longer-info fences, is not a line of the message.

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
