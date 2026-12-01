// A ⏳ line for pending fragments that carries the answered mark and the answered receipt of its ID stays open while a fragment
// is pending, so the final response must repeat its question; the stop hook behavior that prompt-plan's execution rules rely on.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DONE, answer, answered, index, planRepo } from './plan-stop-fixture.mjs';

const stop = (fixture, input = {}) => answer(assert, fixture.fire('Stop', input));
const question = '- [P-01] Should I run fragment 02 now or leave it pending?';
const path = 'review/report.md';
const line = '⏳ [P-01] Fragment 02 remains pending';

for (const client of ['claude', 'codex']) {
  test(`${client}: the line of a pending fragment lets the turn end with its question, and once answered it blocks the Stop that repeats none`, (t) => {
    const fixture = planRepo(t, client);
    fixture.turn();
    fixture.plan({ 'build/00-index.md': index('done', 'pending'), [path]: `${line}\n` });
    assert.deepEqual(stop(fixture, { last_assistant_message: question }), {});
    fixture.fire('UserPromptSubmit', { prompt: 'Leave it pending.' });
    fixture.plan({ [path]: `${line} ${answered()}\n` });
    const result = stop(fixture, { last_assistant_message: 'Finished.' });
    assert.equal(result.decision, 'block');
    assert.match(result.reason, /fragments pending and missing a final question: 02/);
  });

  test(`${client}: one ⏳ line that lists several steps under one ID is asked by one question and the Stop is not blocked`, (t) => {
    const fixture = planRepo(t, client);
    fixture.turn();
    fixture.plan({ 'build/00-index.md': DONE, [path]: '⏳ [P-02] Steps left: commit and push wait on your authorization; deploy waits on the commit\n' });
    const message = '- [P-02] The work is done and nothing is committed yet: should I commit and push now or leave it for later?';
    assert.deepEqual(stop(fixture, { last_assistant_message: message }), {});
  });

  test(`${client}: a line whose steps wait on another person blocks a Stop without its question and lets the one that offers leaving them as they are through`, (t) => {
    const fixture = planRepo(t, client);
    fixture.turn();
    fixture.plan({ 'build/00-index.md': DONE, [path]: '⏳ [P-03] Steps left: deploy waits on the approval of the release owner\n' });
    const blocked = stop(fixture, { last_assistant_message: 'Finished.' });
    assert.equal(blocked.decision, 'block');
    assert.match(blocked.reason, /report\.md:1: ⏳ \[P-03\]/);
    const message = '- [P-03] The work is done and the deploy waits on the release owner: should I leave it as it is or do you want something else?';
    assert.deepEqual(stop(fixture, { last_assistant_message: message }), {});
  });
}
