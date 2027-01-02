// The git mv that record after proposes for a rename that only changes case runs as printed, also for names that read
// like its options, and the fragment records after it. core.ignorecase true gives Linux the refusal too.

import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import { ok } from './prompt-plan-written-types-fixture.mjs';
import { WINDOWS, patchPlan, run, startRepo } from './support.mjs';

for (const [before, after] of [['-rf', '-RF'], ['-RF', '-rf']]) {
  test(`prompt-plan case advice: the proposed git mv takes ${after} back to ${before}, and the fragment records`, { skip: WINDOWS && 'needs bash' }, (t) => {
    const repo = startRepo(t, { 'kept.txt': 'before\n', [before]: 'named like an option\n' });
    ok(repo.git('config', 'core.ignorecase', 'true'));
    const { patch } = patchPlan(repo, ['01']);
    ok(patch('record', '01', 'before'));
    ok(repo.git('mv', '--', before, after));
    repo.write('kept.txt', 'after\n');

    const refused = patch('record', '01', 'after');
    assert.equal(refused.status, 1, `${refused.stdout}${refused.stderr}`);
    const [, old, renamed] = /^ {2}(.+) -> (.+)$/m.exec(refused.stderr) ?? [];
    const command = /git --literal-pathspecs mv (?:-- )?<new spelling> <old spelling>/.exec(refused.stderr)?.[0];
    assert.ok(old && renamed && command, refused.stderr);
    // As printed, with each placeholder replaced by the spelling the listing shows; a function, since $' in a replacement
    // string would mean the text after the match.
    ok(run('bash', ['-c', command.replace('<new spelling>', () => renamed).replace('<old spelling>', () => old)], { cwd: repo.dir }));
    assert.ok(readdirSync(repo.dir).includes(before), `${before} is not back on disk`);
    ok(patch('record', '01', 'after'));
  });
}
