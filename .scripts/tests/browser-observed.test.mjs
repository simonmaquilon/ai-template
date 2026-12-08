// The observation mark of the browser launcher: after a capture or a command of OBSERVING that ends with success,
// browser.mjs writes .temp/playwright-cli/.observed through recordObservation; any other command, a failed one and a
// refused one leave it as it was. The
// launcher runs here against the stand-in npm and Playwright CLI of browser-fixture.mjs, so no real browser starts.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { captureFixture } from './browser-capture-fixture.mjs';
import { fixture } from './browser-fixture.mjs';
import { ROOT } from './support.mjs';

const MARK = join('.temp', 'playwright-cli', '.observed');
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');

// A mark from long ago, so that a rewrite or an untouched file is told apart by content and modification time.
function oldMark(dir) {
  mkdirSync(join(dir, '.temp', 'playwright-cli'), { recursive: true });
  writeFileSync(join(dir, MARK), LONG_AGO.toISOString());
  utimesSync(join(dir, MARK), LONG_AGO, LONG_AGO);
}
const untouched = (dir) => readFileSync(join(dir, MARK), 'utf8') === LONG_AGO.toISOString() && statSync(join(dir, MARK)).mtimeMs === LONG_AGO.getTime();

test('browser-observed exports OBSERVED_FILE and recordObservation writes an ISO date there, creating the folders and replacing an old mark', async (t) => {
  const { OBSERVED_FILE, recordObservation } = await import('../browser-observed.mjs');
  assert.equal(OBSERVED_FILE, '.temp/playwright-cli/.observed');
  mkdirSync(join(ROOT, '.temp'), { recursive: true });
  const dir = mkdtempSync(join(ROOT, '.temp', 'observed-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const before = Date.now();
  recordObservation(dir);
  const text = readFileSync(join(dir, OBSERVED_FILE), 'utf8').trim();
  assert.equal(new Date(text).toISOString(), text, 'the content is an ISO date');
  assert.ok(Date.parse(text) >= before - 2000 && Date.parse(text) <= Date.now() + 2000, text);
  oldMark(dir);
  recordObservation(dir);
  assert.ok(Date.now() - statSync(join(dir, MARK)).mtimeMs < 10000, 'the mark was written again');
  assert.notEqual(readFileSync(join(dir, MARK), 'utf8').trim(), LONG_AGO.toISOString());
});

test('OBSERVING holds exactly the commands that show the page: goto, reload, snapshot, screenshot, find, eval and pdf', async () => {
  const { OBSERVING } = await import('../browser-observed.mjs');
  assert.deepEqual([...OBSERVING].sort(), ['eval', 'find', 'goto', 'pdf', 'reload', 'screenshot', 'snapshot']);
});

test('goto with success leaves the mark, and writes it again when one exists', (t) => {
  const browser = fixture(t);
  assert.equal(existsSync(join(browser.dir, MARK)), false);
  const first = browser(['-s=check', 'goto', 'http://localhost:4173/']);
  assert.equal(first.status, 0, first.stderr);
  const text = readFileSync(join(browser.dir, MARK), 'utf8').trim();
  assert.equal(new Date(text).toISOString(), text);
  oldMark(browser.dir);
  const second = browser(['goto', 'http://localhost:4173/']);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(untouched(browser.dir), false, 'the old mark was replaced');
  assert.ok(Date.now() - statSync(join(browser.dir, MARK)).mtimeMs < 60000);
});

test('each command that shows the page leaves the mark when it ends with success', (t) => {
  const browser = fixture(t);
  for (const args of [['reload'], ['snapshot'], ['screenshot'], ['find', 'Save'], ['eval', '1'], ['pdf']]) {
    rmSync(join(browser.dir, MARK), { force: true });
    const result = browser(args);
    assert.equal(result.status, 0, `${args[0]}: ${result.stderr}`);
    assert.ok(existsSync(join(browser.dir, MARK)), `${args[0]} left no mark`);
  }
});

test('close and click with success neither create the mark nor renew an existing one', (t) => {
  const browser = fixture(t);
  for (const args of [['close'], ['click', 'e1'], ['list'], ['open', 'about:blank']]) {
    const result = browser(args);
    assert.equal(result.status, 0, `${args[0]}: ${result.stderr}`);
    assert.equal(existsSync(join(browser.dir, MARK)), false, `${args[0]} created the mark`);
    oldMark(browser.dir);
    assert.equal(browser(args).status, 0);
    assert.ok(untouched(browser.dir), `${args[0]} renewed the mark`);
    rmSync(join(browser.dir, MARK));
  }
});

test('capture with success leaves the mark', (t) => {
  const capture = captureFixture(t);
  rmSync(join(capture.dir, MARK), { force: true });
  const result = capture(['capture', '--name', 'mark', 'http://localhost:4173/']);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync(join(capture.dir, MARK)), 'capture left no mark');
});

test('a command the CLI ends with an error leaves no mark and an existing one as it was', (t) => {
  const browser = fixture(t);
  assert.equal(browser(['list']).status, 0);
  rmSync(join(browser.dir, MARK), { force: true });
  const [dir] = browser.npmCalls()[0];
  writeFileSync(join(dir, 'node_modules', 'playwright', 'cli.js'), 'process.exit(3)');
  const failed = browser(['goto', 'http://localhost:4173/']);
  assert.equal(failed.status, 3, failed.stderr);
  assert.equal(existsSync(join(browser.dir, MARK)), false, 'no mark after a failed command');
  oldMark(browser.dir);
  assert.equal(browser(['goto', 'http://localhost:4173/']).status, 3);
  assert.ok(untouched(browser.dir), 'the existing mark was not touched');
});

test('a command refused by validation, or a bad configuration, leaves no mark and an existing one as it was', (t) => {
  const browser = fixture(t);
  for (const args of [['run-code', 'x'], ['goto', 'file:///etc/hosts'], ['capture'], ['-s=../x', 'list']]) {
    const refused = browser(args);
    assert.equal(refused.status, 1, args.join(' '));
    assert.equal(existsSync(join(browser.dir, MARK)), false, `${args.join(' ')} left a mark`);
    oldMark(browser.dir);
    assert.equal(browser(args).status, 1);
    assert.ok(untouched(browser.dir), `${args.join(' ')} touched the mark`);
    rmSync(join(browser.dir, MARK));
  }
  writeFileSync(join(browser.dir, '.playwright', 'cli.config.json'), '{ "outputDir": "elsewhere" }');
  assert.equal(browser(['list']).status, 1);
  assert.equal(existsSync(join(browser.dir, MARK)), false);
});
