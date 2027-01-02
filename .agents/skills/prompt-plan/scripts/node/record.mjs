// Records a fragment while it is executed:
//   node record.mjs <NN> before    before the fragment starts; lists the untracked files that version control does not
//                                  ignore, which no patch carries and none can be adopted later
//   node record.mjs <NN> after [--include <path>]... [--leave <path>]... [--leave-tracked <file>]...
//                                  once its checks pass; where the plan has check/NN-check.mjs it refuses, before
//                                  writing anything, unless the newest review/NN-check log stamped after NN.before shows
//                                  a passing run, one with no failing or skipped line, a pending one passing; with no such
//                                  script a fragment has no gate, unless its build file says check: required and the plan
//                                  has check/state.mjs, which refuses it before writing anything; writes NN.patch and
//                                  NN.state, sets the status of the fragment's row in
//                                  build/00-index.md to done, warning and leaving the index as it is when it cannot, and
//                                  lists the files that changed between the previous fragment's record and this
//                                  fragment's before record;
//                                  each --include adopts a file or link the fragment created, so that this and every
//                                  later record captures it, never one the working tree held by that name before it;
//                                  each --leave keeps an untracked file or folder out of the patch on purpose, and every
//                                  new untracked file that version control does not ignore needs one or the other; it
//                                  leaves a tracked file of another task out with --leave-tracked; it
//                                  lists the untracked files of the before record that are gone and that its snapshot
//                                  does not hold, and the files staged since that it held untracked, or that were created
//                                  inside a folder it held untracked whole, which no patch carries; where the file system
//                                  ignores case it refuses, before writing anything, a rename that only changes case made
//                                  with git mv, of a file or of a folder, which apply and revert cannot replay, and a name
//                                  it adds or deletes in another case than an earlier fragment's state records it
//   node record.mjs <NN> restore [--leave-tracked <file>]...
//                                  puts the tracked and adopted files back to the `before` snapshot of a fragment
//                                  that has no `after` yet, except foreign tracked files named by --leave-tracked; lists the new
//                                  untracked and staged files, which it leaves in place, and the files it writes back
//                                  that the index no longer tracks, which stay untracked
//   Each phase refuses to run while core.ignorecase is false or unset on a file system that ignores case, and, before any
//   snapshot, an index entry in a second spelling of a name, one the file system takes
//   for the same file, that neither the snapshot it builds on nor the last commit holds, until git rm --cached takes it
//   out; and a file of that snapshot that stays on disk while the index no longer tracks it, which no patch can carry,
//   until git add tracks it again or, in after, the agent deletes one the fragment removed with git rm that a build or
//   install wrote again. after and restore also refuse a change to a file the index or the before snapshot holds in two
//   spellings, the deletion of one included, which no patch can replay, or to one of two files of that snapshot whose
//   names read alike as text, since the record could not say which one changed.
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import {
  BYTES, NAMES, PARTIAL, PartialWrite, READ_ALIKE, adoptedFiles, asBytes, asListed, asText, beforeFile, caseOnlyRenames, fragments, git, gitlinks, ignoresCase, inPlan, inRealFolders, isText,
  listing, loadState, look, nameKey, nestedGit, newUntracked, obstructed, onDisk, outsideIndex, ownRepository, patchBetween, patchFile, pathKey, planPath, position, rawChanges, readAlike, readAs, recorded,
  TRACK_AGAIN, TWO_SPELLINGS, refuse, requireCaseConfig, requireIndexed, requireOneSpelling, requireRoot, requireSnapshot, requireVisible, root, selectFragments, shellName, shellNames, shellPath, snapshotTree, stateFile, storeEnv, untrackedBefore, untrackedFile,
  planDir, untrackedList, untrackedNow, writePatch,
} from './common.mjs';

const USAGE = 'Usage: node record.mjs <NN> before|after|restore, where after takes --include <file> and --leave <path>, and after and restore take --leave-tracked <file>, each repeated per path';
const [arg, phase, ...options] = process.argv.slice(2);
const [number] = selectFragments(arg, { allowAll: false });
if (!['before', 'after', 'restore'].includes(phase)) refuse(USAGE);
requireCaseConfig();
const flags = phase === 'after' ? ['--include', '--leave', '--leave-tracked'] : phase === 'restore' ? ['--leave-tracked'] : [];
if (options.length % 2 || options.some((option, i) => (i % 2 === 0 ? !flags.includes(option) : !option))) refuse(USAGE);
// Each path given as one from the repository's root, through its real folders, which must lie inside it, outside the
// plan and outside any .git folder, compared without case where the file system ignores it.
const foldCase = ignoresCase() ? (text) => text.toLowerCase() : (text) => text;
const resolved = (given) => {
  const absolute = resolve(process.cwd(), given);
  let folder;
  try {
    folder = realpathSync.native(dirname(absolute));
  } catch {
    folder = null;
  }
  // The name as the folder spells it on disk, so a name typed in another case or form names the same file.
  const spelled = (name) => foldCase(process.platform === 'darwin' ? name.normalize('NFC') : name);
  let entries = [];
  try {
    entries = folder ? readdirSync(folder) : [];
  } catch {
    // A file where the folder should be: the path names nothing, which the refusals below report.
  }
  const onDiskName = folder ? (entries.find((entry) => spelled(entry) === spelled(basename(absolute))) ?? basename(absolute)) : '';
  const native = folder ? relative(realpathSync.native(root), join(folder, onDiskName)) : '';
  const path = native.split(sep).join('/');
  const segments = foldCase(path).split('/');
  const plan = foldCase(planPath);
  const inside = native && !isAbsolute(native) && segments[0] !== '..' && !segments.includes('.git')
    && !(inPlan(planPath) && (foldCase(path) === plan || foldCase(path).startsWith(`${plan}/`)));
  const stat = inside ? onDisk(path) : null;
  return stat ? { path, stat } : null;
};
const given = (flag) => options.flatMap((option, i) => (i % 2 === 0 && option === flag ? [options[i + 1]] : []));
const include = given('--include').map((path) => {
  const found = resolved(path);
  if (!found?.stat.isFile() && !found?.stat.isSymbolicLink()) refuse(`--include ${path} names no file inside the repository, outside the plan and outside .git.`);
  // The name as git spells it, which on macOS is composed where the disk may keep it decomposed.
  return git(['ls-files', '-z', '--others', '--cached', '--', `:(literal)${found.path}`]).split('\0').find(Boolean) ?? found.path;
});
const leave = given('--leave').map((path) => {
  const found = resolved(path);
  if (!found) refuse(`--leave ${path} names no file or folder inside the repository, outside the plan and outside .git.`);
  return found.path;
});
const before = beforeFile(number);
// A later fragment's records build on this one's, so this one's before and after records are never taken again.
const later = fragments().filter((other) => other > number && (existsSync(beforeFile(other)) || loadState(other)));
if (later.length) refuse(`Fragment ${number} keeps its records and its working tree: fragments ${later.join(', ')} already have records that build on them.`);
// Fragments run in order, so none starts while an earlier one has a before record and no after record.
const open = fragments().filter((other) => other < number && existsSync(beforeFile(other)) && !loadState(other));
if (phase === 'before' && open.length) refuse(`Fragment ${number} cannot start while fragment ${open.join(', ')} has a before record and no after record; record its after first, or remove its before record if the user drops it.`);
const previous = fragments().filter((other) => other < number && loadState(other)).at(-1);
// NN.before holds the snapshot and, on its second line, the repository or worktree it was taken in; NN.untracked holds
// the names untracked then.
const beforeRecord = () => {
  if (!existsSync(before)) refuse(`Missing ${number}.before: run "node record.mjs ${number} before" first.`);
  const [tree, recordedRoot] = readFileSync(before, 'utf8').split('\n');
  requireRoot(recordedRoot, `Fragment ${number}'s before record`);
  return { tree: tree.trim(), untracked: untrackedList(number) };
};
const report = (heading, lines) => {
  if (lines.length) console.log([`Fragment ${number}: ${heading}:`, ...lines].join('\n  '));
};
// A path of changes as a message shows it for a command, with the bytes the changes hold it by; absent, the side where
// it is null, tells it there from another that reads the same.
const shownIn = (path, changes, absent) => shellNames(path, () => changes[BYTES].filter((file) => !absent || file[absent] === null).map(({ name }) => name));

const literalPath = (path) => !/[:\\\x00-\x1f\x7f]/.test(path) && path.split('/').every((part) => part && !['.', '..', '.git'].includes(part.toLowerCase()));
const overlaps = (path, owned) => path === owned || path.startsWith(`${owned}/`) || owned.startsWith(`${path}/`);

// An exclusion can only leave an existing regular tracked file at the same path, so it cannot split a rename.
function trackedExclusions(tree) {
  const paths = given('--leave-tracked');
  if (!paths.length) return [];
  requireSnapshot(tree, `Fragment ${number}'s before snapshot`);
  const build = join(planDir, 'build');
  const fragment = readdirSync(build).find((name) => name.startsWith(`${number}-`) && name.endsWith('.md'));
  const declared = fragment ? [...readFileSync(join(build, fragment), 'utf8').matchAll(/^\s*<!-- write-path: (.+?) -->\s*$/gm)].map(([, path]) => path) : [];
  // Without declared write paths nothing says which tracked files the fragment owns, so an owned one could be left out.
  if (!declared.length) refuse(`--leave-tracked needs fragment ${number} to declare the paths its work writes, as <!-- write-path: path --> lines in its build file; declare them and run again.`);
  const bad = declared.filter((path) => !literalPath(path));
  if (bad.length) refuse(`--leave-tracked cannot verify the write paths of fragment ${number}:`, bad);
  const owned = declared.map(pathKey);
  const previousFiles = fragments().filter((fragment) => fragment < number)
    .flatMap((fragment) => Object.keys(loadState(fragment)?.files ?? {}).map((path) => [fragment, pathKey(path)]));
  const indexPaths = new Map();
  for (const record of git(['ls-files', '--stage', '-z']).split('\0').filter(Boolean)) {
    const split = record.indexOf('\t');
    const path = record.slice(split + 1);
    const key = pathKey(path);
    indexPaths.set(key, [...(indexPaths.get(key) ?? []), [record.slice(0, split), path]]);
  }
  const beforeFiles = git(['ls-tree', '-z', '-r', '--full-tree', tree], { env: storeEnv() }).split('\0').filter(Boolean);
  const original = new Map(beforeFiles.map((entry) => [entry.slice(entry.indexOf('\t') + 1), entry.slice(0, 6)]));
  const included = new Set(include.map(pathKey));
  return paths.map((path) => {
    const key = pathKey(path);
    if (!literalPath(path) || (inPlan(planPath) && overlaps(key, pathKey(planPath)))) refuse(`--leave-tracked ${JSON.stringify(path)} must name a literal repository-relative file outside the plan and .git.`);
    if (owned.some((item) => overlaps(key, item)) || included.has(key)) refuse(`--leave-tracked ${path} overlaps a write path of fragment ${number}.`);
    const earlier = previousFiles.find(([, item]) => overlaps(key, item));
    if (earlier) refuse(`--leave-tracked ${path} overlaps a path of earlier fragment ${earlier[0]}.`);
    const entries = indexPaths.get(key);
    const [entry, name] = entries?.[0] ?? [];
    if (entries?.length !== 1 || !/^100(?:644|755) \S+ 0$/.test(entry) || !/^100(?:644|755)$/.test(original.get(name))
      || !inRealFolders(name) || !onDisk(name)?.isFile()) {
      refuse(`--leave-tracked ${path} must name the same regular tracked file in the before snapshot, the index, and on disk. Leave a rename outside the plan.`);
    }
    return name;
  }).filter((path, index, all) => all.indexOf(path) === index);
}

// The first two lines are the patch script's legacy record. New plans also record the project evidence projection.
async function beforeEvidence() {
  const helper = join(planDir, 'check', 'state.mjs');
  if (!lstatSync(helper, { throwIfNoEntry: false })) return '';
  // Capture failure leaves both before records unwritten.
  let why = 'check/state.mjs is no regular file in a folder of the plan';
  try {
    if (lstatSync(helper).isFile() && lstatSync(dirname(helper)).isDirectory()) {
      const { captureProject, declaredTestPaths, inputProblem } = await import(pathToFileURL(helper).href);
      const state = captureProject(root, planDir);
      if (state) return `${JSON.stringify({ ...state, testPaths: declaredTestPaths(planDir, number) })}\n`;
      why = inputProblem?.(planDir, root);
    }
  } catch (error) {
    why = error.message;
  }
  refuse(`Fragment ${number} cannot record before: project evidence could not be captured${why ? `: ${why}` : '.'}`);
}

// A plan that checks the fragment records it only after a passing run of that check: the newest check log in review/
// stamped after the before record, ending with the exit status 0 that lib writes when its process exits, and with no
// failing or skipped line, which lib writes as one "## FAIL" or "## SKIPPED" heading per line. A killed process leaves
// no exit status, and a log of an all run for a later fragment skips slow lines. A stamp in the future is no evidence.
async function requirePassingCheck() {
  const script = `check/${number}-check.mjs`;
  const stateHelper = join(planDir, 'check', 'state.mjs');
  if (!existsSync(join(planDir, script))) {
    if (lstatSync(stateHelper, { throwIfNoEntry: false })?.isFile() && lstatSync(dirname(stateHelper)).isDirectory()) {
      const { buildChecks } = await import(pathToFileURL(stateHelper).href);
      if (buildChecks(planDir).get(number)?.required) refuse(`Fragment ${number} cannot finish: its required check ${script} is missing.`);
    }
    return;
  }
  const since = Math.floor(statSync(before).mtimeMs);
  const stamp = new RegExp(`^${number}-check-(\\d{4}-\\d{2}-\\d{2})T(\\d{2})-(\\d{2})-(\\d{2})-(\\d{3})Z\\.log$`);
  const reviewDir = join(planDir, 'review');
  const stamped = (existsSync(reviewDir) ? readdirSync(reviewDir) : []).flatMap((name) => {
    const [, day, hour, minute, second, millis] = stamp.exec(name) ?? [];
    return day ? [{ name, time: Date.parse(`${day}T${hour}:${minute}:${second}.${millis}Z`) }] : [];
  }).filter(({ time }) => time >= since).sort((a, b) => (a.name < b.name ? -1 : 1));
  const latest = stamped.at(-1);
  const helper = join(planDir, 'check', 'report.mjs');
  const versioned = lstatSync(helper, { throwIfNoEntry: false });
  if (latest?.time <= Date.now() + 5000) {
    if (versioned) {
      if (versioned.isFile() && lstatSync(dirname(helper)).isDirectory() && lstatSync(stateHelper, { throwIfNoEntry: false })?.isFile()) {
        const { readRun } = await import(pathToFileURL(helper).href);
        const { captureState } = await import(pathToFileURL(stateHelper).href);
        const receipt = readRun(planDir, latest.name);
        const current = captureState(root, planDir);
        if (current && receipt?.stateBefore === current && receipt.stateAfter === current && receipt.exit === 0
          && receipt.checks.every(({ status }) => status === 'PASS' || status === 'PENDING')) return;
      }
    } else {
      const log = readFileSync(join(reviewDir, latest.name), 'utf8');
      if (log.startsWith(`Fragment ${number} \u00b7 check run`) && log.endsWith('\n## EXIT 0\n') && !/^## (?:FAIL|SKIPPED) /m.test(log)) return;
    }
  }
  const shown = inPlan(planPath) ? `${planPath}/${script}` : join(planDir, script);
  const reason = versioned ? 'has stale or incomplete evidence, or did not pass' : 'does not pass, is not complete, or is stamped in the future';
  // What keeps the project or the files of check/ and build/ from being read leaves every run stale, and the helper names it.
  const usable = versioned && lstatSync(stateHelper, { throwIfNoEntry: false })?.isFile() && lstatSync(dirname(stateHelper)).isDirectory();
  const problem = usable ? (await import(pathToFileURL(stateHelper).href)).inputProblem?.(planDir, root) : null;
  const why = problem ? `its evidence inputs cannot be fingerprinted, so no check run is current: ${problem.replace(/\.$/, '')}`
    : latest ? `its latest check run after the before record, ${latest.name}, ${reason}` : 'no run of its check after the before record passed';
  refuse(`Refusing to record fragment ${number}: ${why}. Run the command below from the project root, fix what it reports, and record again:`, [`node ${shellPath(shown)}`]);
}

// A fragment that declares test paths records only once review/ holds the red receipt that check/evidence.mjs wrote for
// its before record: status red, a log that matches the receipt's hash, the declared test paths, and the project
// snapshot of NN.before as the project it ran on. A fragment that declares none, a plan without the state helper, and a
// before record older than the project snapshot, which has no third line, have no such gate.
async function requireRedEvidence() {
  const helper = join(planDir, 'check', 'state.mjs');
  if (!lstatSync(helper, { throwIfNoEntry: false })?.isFile() || !lstatSync(dirname(helper)).isDirectory()) return;
  const project = readFileSync(before, 'utf8').split('\n')[2];
  if (!project) return;
  const { HASH, STAMP, declaredTestPaths, localNames, projectFingerprint, readLocal, readLog } = await import(pathToFileURL(helper).href);
  let declared;
  let expected;
  try {
    declared = declaredTestPaths(planDir, number);
    expected = projectFingerprint(JSON.parse(project), declared);
  } catch (error) {
    refuse(`Refusing to record fragment ${number}: its test path declarations or its before record cannot be read: ${error.message}`);
  }
  if (!declared.length) return;
  const pattern = new RegExp(`^${number}-tests-before-${STAMP}\\.json$`);
  let names = [];
  try {
    names = localNames(planDir, 'review').filter((name) => pattern.test(name));
  } catch {
    // An unreadable review/ holds no receipt, which the refusal below reports.
  }
  const valid = names.some((name) => {
    try {
      const receipt = JSON.parse(readLocal(planDir, `review/${name}`).toString('utf8'));
      const log = readLog(planDir, `review/${name.replace(/\.json$/, '.log')}`);
      return receipt.version === 1 && receipt.status === 'red' && HASH.test(receipt.sha256 ?? '') && log?.sha256 === receipt.sha256
        && JSON.stringify(receipt.testPaths) === JSON.stringify(declared) && Boolean(expected) && receipt.projectBefore === expected;
    } catch {
      return false;
    }
  });
  if (valid) return;
  const shown = inPlan(planPath) ? `${planPath}/check/evidence.mjs` : join(planDir, 'check', 'evidence.mjs');
  refuse(`Refusing to record fragment ${number}: it declares test paths and review/ holds no red receipt for its before record. Before the implementation, run the command below from the project root, which writes ${number}-tests-before-<UTC timestamp>.log and its .json receipt; a receipt that is not red, whose log changed, or taken for other test paths or another before record does not count:`,
    [`node ${shellPath(shown)} ${number} red ${declared.map((path) => `--test-path ${shellPath(path)}`).join(' ')} --expect <failure text> -- <command> <args>`]);
}

// Sets the status of the fragment's row in build/00-index.md, the row whose first cell links NN-<slug>.md, to done; with
// no index, no such row or several, or a last cell that is no status, it warns and leaves the index as it is.
function markDone() {
  const index = join(planDir, 'build', '00-index.md');
  const warn = (why) => console.error(`Warning: ${why}, so set the status of fragment ${number} to done in build/00-index.md by hand.`);
  if (!existsSync(index)) return warn('build/00-index.md does not exist');
  const lines = readFileSync(index, 'utf8').split('\n');
  const link = new RegExp(`^\\s*\\|[^|]*\\]\\((?:\\./)?${number}-[^)/]*\\.md\\)`);
  const rows = lines.flatMap((line, at) => (link.test(line) ? [at] : []));
  if (rows.length !== 1) return warn(`build/00-index.md has ${rows.length || 'no'} rows whose first cell links ${number}-<slug>.md`);
  const status = /^(.*\|[ \t]*`?)(?:pending|failed|blocked|done)(`?[ \t]*\|[ \t\r]*)$/.exec(lines[rows[0]]);
  if (!status) return warn(`the last cell of the row of fragment ${number} in build/00-index.md is no status (pending, done, failed, or blocked)`);
  lines[rows[0]] = `${status[1]}done${status[2]}`;
  writeFileSync(index, lines.join('\n'));
  console.log(`Fragment ${number}: status set to done in build/00-index.md.`);
}

// The files that changed between the last earlier record and this fragment's before record: a tracked or adopted file
// this fragment's work changed before that record shows here although no NN.state lists it.
function listChanged(from) {
  if (!previous) return;
  const between = `between fragment ${previous}'s after record and this fragment's before record`;
  try {
    const changed = git([...NAMES, loadState(previous).afterTree, from], { env: storeEnv() }).split('\0').filter(Boolean);
    if (changed.length) report(`files changed ${between}`, changed);
    else console.log(`Fragment ${number}: no file changed ${between}.`);
  } catch (error) {
    console.error(`Fragment ${number} is recorded, but the files changed ${between} could not be listed:\n${error.message}`);
    process.exitCode = 1;
  }
}

// The nested repositories of a snapshot, each with whether it has work of its own not committed, which no patch carries
// either, or null where that is unknown, as under a name that is no UTF-8, where git cannot be run here. Only a folder
// that holds a repository of its own counts, which snapshotTree refuses if git cannot read it.
const nestedWork = (tree) => listing(['ls-tree', '-r', '-z', '--full-tree', tree], { env: storeEnv() })
  .filter((record) => record.startsWith('160000 '))
  .map((record) => record.slice(record.indexOf('\t') + 1))
  .filter((name) => look(name)?.isDirectory() && look(`${name}/.git`))
  .map((name) => [asText(name), isText(name) ? ownWork(join(root, asText(name))) : null]);
// git status runs without the optional locks that would rewrite any index, and not at all where a file has a filter
// attribute, whose program it would run on the files it compares. Asked about a repository nested in this one, it would
// run another status there, so each of those is asked here in turn.
function ownWork(folder) {
  const ask = (args, input) => {
    const result = nestedGit(folder, ['--no-optional-locks', ...args], { encoding: 'latin1', input });
    return result.status === 0 && !/^error: Could not read /m.test(result.stderr) ? result.stdout : null;
  };
  const listed = ask(['ls-files', '--stage', '-z']);
  if (listed === null) return null;
  const records = listed.split('\0').filter(Boolean);
  const names = records.map((record) => record.slice(record.indexOf('\t') + 1));
  const attributes = ask(['check-attr', '--stdin', '-z', '-a'], Buffer.from(names.map((name) => `${name}\0`).join(''), 'latin1'));
  const filtered = attributes === null || attributes.split('\0').some((field, i) => i % 3 === 1 && field === 'filter');
  const status = filtered ? null : ask(['status', '--porcelain', '--ignore-submodules=dirty']);
  const inner = names.filter((_, i) => records[i].startsWith('160000 ')).map((name) => {
    if (!isText(name)) return null;
    const nested = join(folder, asText(name));
    return ownRepository(nested) && ownWork(nested);
  });
  if (status?.trim() || inner.includes(true)) return true;
  return status === null || inner.includes(null) ? null : false;
}

if (phase === 'before') {
  // Done fragments are append-only: later records build on this one's, so it is never recorded again.
  if (existsSync(stateFile(number))) refuse(`Fragment ${number} is already recorded; a recorded fragment is never recorded again, and revert.mjs undoes it.`);
  // A fragment resumed or retried keeps the before record it already ran.
  if (existsSync(before)) refuse(`Fragment ${number} already has its before record; a fragment resumed or retried keeps it, and record ${number} restore returns to it.`);
  if (previous) requireRoot(loadState(previous).root, `Fragment ${previous}'s record`);
  // This record builds on every earlier recorded fragment, so all of them are applied.
  const prior = recorded().filter((other) => other < number);
  requireOneSpelling(`Fragment ${number} cannot start`, previous && loadState(previous).afterTree, previous ? `fragment ${previous}'s after record` : '');
  if (previous) requireIndexed(loadState(previous).afterTree, `Fragment ${number} cannot start`, `fragment ${previous}'s after record`, TRACK_AGAIN);
  const { applied, mismatched } = prior.length ? position(prior) : { applied: 0 };
  if (applied === null) refuse(`Fragment ${number} cannot start: these files match no recorded fragment state:`, mismatched.length ? mismatched : ['(a mix of states from different fragments)']);
  if (applied < prior.length) refuse(`Fragment ${number} cannot start until the fragments recorded before it are applied: run apply ${prior.slice(applied).join(', ')} first.`);
  const evidence = await beforeEvidence();
  // Recorded, the link would be the state the fragment starts from, and no later record would name what it hides.
  const linked = listing(['ls-files', '-z', '--stage']).filter((record) => record.startsWith('160000 '))
    .map((record) => record.slice(record.indexOf('\t') + 1)).filter((name) => inRealFolders(name, look) && look(name)?.isSymbolicLink());
  if (linked.length) refuse(`Fragment ${number} cannot start: a link stands in the place of these nested repositories, so nothing tells what they hold; put each back, or have the index track its link with git --literal-pathspecs add -- <file>:`, linked.map(shellName));
  let names;
  try {
    names = untrackedNow();
  } catch (error) {
    refuse(`Fragment ${number} cannot start: git cannot list the untracked files, as when the last commit's tree is missing or cannot be read, so nothing was recorded:`, [error.message.trim()]);
  }
  const { tree, unread } = snapshotTree({ adopted: adoptedFiles(number) });
  writeFileSync(untrackedFile(number), gzipSync(JSON.stringify(names.map(asListed))));
  writeFileSync(before, `${tree}\n${root}\n${evidence}`);
  console.log(`Fragment ${number}: initial state recorded.`);
  // Files earlier fragments adopted are carried by their patches, so they are no part of this listing.
  report('untracked files that version control does not ignore, which no patch carries and which cannot be adopted later', newUntracked(untrackedBefore(adoptedFiles(number).map(asBytes))).map(asText));
  report('nested repositories git could not read here, so nothing tells what they hold; where one lacks an object, which git is not let fetch here, run git ls-files --stage and then git status in it if you trust it, and in one whose name is no UTF-8 git cannot be run here', unread);
} else if (phase === 'after') {
  const { tree: from, untracked } = beforeRecord();
  await requireRedEvidence();
  await requirePassingCheck();
  const leftTracked = trackedExclusions(from);
  const twoSpellings = requireOneSpelling(`Refusing to record fragment ${number}`, from, 'its before snapshot');
  requireIndexed(from, `Refusing to record fragment ${number}`, 'its before snapshot',
    `${TRACK_AGAIN}; delete instead each one the fragment removed with git rm, from the index and the disk, that a build or install wrote again, never one taken out of the index alone`);
  const wasUntracked = untrackedBefore(untracked);
  // A file the working tree held by that name before this fragment is no change a patch can carry: version control
  // tracks it when a commit adds it, and --include adopts only a file the fragment created. The before snapshot names
  // every tracked and adopted one, the untracked list every other.
  const inBefore = () => {
    try {
      return listing(['ls-tree', '-r', '-z', '--name-only', '--full-tree', from], { env: storeEnv() }).filter(Boolean);
    } catch {
      return []; // requireSnapshot below reports a before snapshot it cannot read.
    }
  };
  // Read once, when a check needs it. Names go byte for byte here, and the ones given on the command line are text.
  let treePaths;
  const treeList = () => (treePaths = treePaths ?? inBefore());
  let treeNames;
  const inTree = (name) => {
    treeNames = treeNames ?? new Set(treeList().map(nameKey));
    return treeNames.has(nameKey(name));
  };
  const held = include.filter((path) => inTree(asBytes(path)) || wasUntracked(asBytes(path)));
  if (held.length) {
    // How each name was held: by name, as the before snapshot or the untracked list spells it; by a spelling that differs
    // from the snapshot's only in case, which git does not record as a rename; or, if neither, inside a folder that the
    // list names as one.
    const composed = (path) => (process.platform === 'darwin' ? path.normalize('NFC') : path);
    const spelled = new Set([...treeList(), ...untracked].map((name) => composed(asText(name))));
    const listed = untrackedBefore(untracked.filter((name) => !name.endsWith('/')));
    const byName = held.filter((path) => spelled.has(composed(path)) || (!inTree(asBytes(path)) && listed(asBytes(path))));
    const byCase = held.filter((path) => !byName.includes(path) && inTree(asBytes(path)));
    const groups = [
      ['--include names files the working tree held by that name before this fragment, which no patch carries, so leave them as they are; only a commit the prompt authorizes can start tracking one:', byName],
      [`--include names files inside a folder that ${number}.untracked lists as one name, which stands for every file in it, new ones too, so no patch can carry them:`,
        held.filter((path) => !byName.includes(path) && !byCase.includes(path))],
      ['--include names files that differ from a path of the before snapshot only in case, which git does not record as a rename on this file system, so no patch can carry them:', byCase],
    ].filter(([, names]) => names.length);
    refuse(groups.map(([message, names]) => [message, ...names].join('\n  ')).join('\n'));
  }
  // A file or link the index tracks, or an earlier fragment adopted, has its change in the patch whatever --leave says,
  // except a tracked one that the working tree held untracked at the before record, which the snapshot leaves out; a
  // folder may hold both kinds.
  const adoptedBefore = new Set(leave.length ? adoptedFiles(number).map(pathKey) : []);
  const indexed = new Set(leave.length ? git(['ls-files', '-z', '--cached', '--', ...leave.map((path) => `:(literal)${path}`)]).split('\0').map(pathKey) : []);
  const carried = leave.filter((path) => !onDisk(path)?.isDirectory() && (adoptedBefore.has(pathKey(path)) || (indexed.has(pathKey(path)) && !wasUntracked(asBytes(path)))));
  if (carried.length) refuse('--leave names files the index tracks or an earlier fragment adopted, whose change the patch carries; it covers only untracked files and folders:', carried);
  // Each new untracked file that version control does not ignore is adopted or left, so none slips out of the patch by
  // oversight; a file in a folder version control ignored whole then counts as held, and a left folder covers the files
  // below it. An earlier fragment's adopted file is in every snapshot whatever the index says, so one unstaged since is no
  // new file.
  const covered = [...adoptedFiles(number), ...include, ...leave, ...leave.map((path) => `${path}/`)].map(asBytes);
  const uncovered = newUntracked(untrackedBefore([...untracked, ...covered]));
  const groups = [
    ['adopt each one its work needs with --include <file>, and cover the rest with --leave <path>, a file or a folder:', uncovered.filter(isText)],
    ['--include and --leave cannot take these, whose names are no UTF-8, so stage each one its work needs with git --literal-pathspecs add -- <file>, and rename each of the rest, or cover with --leave the folder it lies in:',
      uncovered.filter((name) => !isText(name))],
  ].filter(([, names]) => names.length);
  if (groups.length) refuse(`Fragment ${number} has untracked files that version control does not ignore and the before record did not hold; ${groups.map(([message, names]) => [message, ...names.map(shellName)].join('\n  ')).join('\n')}`);
  requireSnapshot(from, `Fragment ${number}'s before snapshot`);
  // A name the list holds as text may be that of a file staged since or only read like it.
  const unsure = untracked.filter(readAs);
  const readsAlike = untrackedBefore(unsure);
  const doubtful = unsure.length ? listing(['ls-files', '-z', '--cached']).filter((name) => name && readsAlike(name) && !inTree(name)) : [];
  if (doubtful.length) refuse(`Refusing to record fragment ${number}: an earlier version of this script wrote ${number}.untracked, without the bytes of names that are no UTF-8, so nothing tells whether the working tree held these staged files untracked at the before record, which no patch may carry, or the fragment created them; rename each one it created to a UTF-8 name, and take the others out of the index with git --literal-pathspecs rm --cached -- <file>:`, doubtful.map(shellName));
  // Where the file system ignores case, git apply never renames a file or folder on disk, so a rename that only changes
  // case, such as git mv notes.md NOTES.md or git mv of each file of a folder, shows as a deletion and an addition of
  // names that are one, which apply and revert could not tell applied from reverted: it is refused before anything is
  // written. A plain mv leaves the index as it was, so it makes no such pair and caseOnlyRenames reports it below. A name
  // this fragment adds or deletes in another case than an earlier fragment's state records it is such a pair across
  // fragments, since the index keeps the spelling it had, so the earlier fragment's name and this one's stand for one file.
  const refuseCasePairs = (files) => {
    const added = new Map();
    for (const path of Object.keys(files).filter((name) => files[name].before === null)) added.set(pathKey(path), [...(added.get(pathKey(path)) ?? []), path]);
    const spellings = new Map();
    for (const other of fragments().filter((fragment) => fragment < number)) {
      for (const path of Object.keys(loadState(other)?.files ?? {})) spellings.set(pathKey(path), [...(spellings.get(pathKey(path)) ?? []), [other, path]]);
    }
    const pairs = (from, to) => from.flatMap((gone) => to.map((path) => `${gone} -> ${path}`));
    // A record whose snapshots and patch no longer give the bytes of its names is no reason to hide this refusal.
    const shownEarlier = (other, path) => {
      try {
        return shownIn(path, loadState(other).files);
      } catch {
        return [shellPath(path)];
      }
    };
    const within = Object.keys(files).filter((name) => files[name].after === null)
      .flatMap((gone) => (added.get(pathKey(gone)) ?? []).flatMap((path) => pairs(shownIn(gone, files, 'after'), shownIn(path, files, 'before'))));
    const across = Object.keys(files).filter((name) => (files[name].before === null) !== (files[name].after === null))
      .flatMap((path) => (spellings.get(pathKey(path)) ?? []).filter(([, earlier]) => earlier !== path)
        .flatMap(([other, earlier]) => pairs(shownEarlier(other, earlier), shownIn(path, files, files[path].before === null ? 'before' : 'after'))
          .map((pair) => `earlier fragment ${other}: ${pair}`)));
    if (within.length || across.length) {
      // The advice follows the pairs it refers to. A rename within the fragment is undone by moving the file back and
      // then belongs to the user, outside every patch; a pair across fragments is no rename to move back, since the
      // earlier fragment's record holds the other spelling. Every pair, of either kind, is reported as outside every
      // patch, which is said once for all of them. The warning sign is escaped, as its emoji form holds an invisible
      // variation selector.
      const undo = "undo the rename by moving the file back to the old spelling, for example with git --literal-pathspecs mv -- <new spelling> <old spelling>, record again, and make the rename after closing, once no fragment remains to run, by the user or through a commit the prompt authorizes then";
      const spell = "write the file under the spelling the earlier fragment recorded, or leave the rename until after closing, once no fragment remains to run, by the user or through a commit the prompt authorizes then";
      const advice = within.length && across.length ? `for a pair that names no earlier fragment, ${undo}; for a pair that names one, ${spell}` : within.length ? undo : spell;
      refuse(`Refusing to record fragment ${number}: a rename that only changes case, of a file or of a folder, cannot be recorded on this file system, since apply and revert cannot replay it. Renamed only in case:\n  ${[...within, ...across].join('\n  ')}\nTo record it, ${advice}. Report every pair above as \u26a0\ufe0f outside every patch.`);
    }
  };
  const snapshot = { base: from, adopted: [...adoptedFiles(number), ...include], untracked, leftTracked };
  // Both entries of a file the index or the before snapshot holds in two spellings read the one file on disk, so a change
  // shows twice, and apply and revert would write the file twice over, or find it deleted under one spelling only.
  const refuseDoubled = (changes) => {
    const alike = readAlike(changes, twoSpellings);
    if (alike.length) refuse(`Refusing to record fragment ${number}: it changed ${READ_ALIKE}:`, alike);
    const doubled = Object.keys(changes).filter((path) => twoSpellings.has(pathKey(path)));
    if (doubled.length) refuse(`Refusing to record fragment ${number}: it changed ${TWO_SPELLINGS}:`, doubled.flatMap((path) => shownIn(path, changes)));
  };
  // Both checks run first on a snapshot that stores nothing, so a refusal leaves in patch/objects no object of a file it
  // read, such as one --include named, and then on the recorded one, which a file changed meanwhile could set apart.
  const checks = (changes) => {
    if (ignoresCase()) refuseCasePairs(changes);
    refuseDoubled(changes);
  };
  if (ignoresCase() || twoSpellings.size) checks(snapshotTree({ ...snapshot, transient: true, changesFrom: from }).changes);
  const { tree: to, staged } = snapshotTree(snapshot);
  const files = rawChanges(from, to);
  checks(files);
  // The patch is written as bytes; a fragment that changes no file gets an empty patch and a state that lists no file.
  writeFileSync(patchFile(number), Object.keys(files).length ? patchBetween(from, to, `fragment ${number}'s before snapshot`) : Buffer.alloc(0));
  const exclusions = leftTracked.length ? { leftTracked } : {};
  writeFileSync(stateFile(number), `${JSON.stringify({ root, beforeTree: from, afterTree: to, files, included: include, left: leave, ...exclusions }, null, 2)}\n`);
  rmSync(before);
  rmSync(untrackedFile(number));
  console.log(`Fragment ${number}: ${Object.keys(files).length} file(s) in ${number}.patch and ${number}.state.`);
  markDone();
  report('nested repositories, whose contents no patch carries, so apply and revert refuse them', gitlinks(files));
  const work = nestedWork(to);
  report('nested repositories with uncommitted work of their own, which no patch carries', work.filter(([, own]) => own).map(([path]) => path));
  report('nested repositories that may hold uncommitted work of their own, which no patch carries; git could not tell without starting a program that the repository\'s own configuration names, such as a filter, or fetching an object the repository lacks, so look in each by hand',
    work.filter(([, own]) => own === null).map(([path]) => path));
  report('renamed only in case, which git does not record on this file system, so no patch carries the new names', caseOnlyRenames(to));
  report('files staged since its before record that the working tree held untracked then, or created inside a folder it held untracked whole, which no patch carries', staged.map(asText));
  report('foreign tracked files left outside the patch', leftTracked);
  // A folder entry stands for files never listed one by one, so only the names that are files come. The before snapshot
  // holds an adopted file, so the patch records its deletion and revert brings it back. A name under a link reads another file, one of the link's target, so it is no file of the working tree and is gone.
  // One the list holds as text is gone where no untracked name reads like it, ignored ones included, as ls-files lists them
  // without the last commit, whose tree may be unreadable when this record already stands.
  const alike = unsure.length ? new Set(listing(['ls-files', '-z', '--others']).map((name) => pathKey(asText(name)))) : null;
  const gone = (name) => (readAs(name) ? !alike.has(pathKey(name)) && !inTree(asBytes(name)) : !(inRealFolders(name, look) && look(name)) && !inTree(name));
  report('files untracked at the before record that are gone now, which no patch carries, so revert cannot bring them back',
    untracked.filter((name) => !name.endsWith('/') && gone(name)).map((name) => (readAs(name) ? name : asText(name))).sort());
  listChanged(from);
} else if (phase === 'restore') {
  if (existsSync(stateFile(number))) refuse(`Fragment ${number} is already recorded; use revert.mjs instead.`);
  const { tree: initial, untracked } = beforeRecord();
  const leftTracked = trackedExclusions(initial);
  const twoSpellings = requireOneSpelling(`Refusing to restore fragment ${number}`, initial, 'its before snapshot');
  requireIndexed(initial, `Refusing to restore fragment ${number}`, 'its before snapshot',
    'track each again with git --literal-pathspecs add -- <file>, with -f for an ignored one, after keeping a copy of any that holds work that is not the fragment\'s, since the restore then writes the before snapshot\'s contents over it');
  // A file staged during the fragment is as much left in place as an untracked one, since a restore writes nothing to it.
  const { tree: now, added, staged } = snapshotTree({ base: initial, adopted: adoptedFiles(number), untracked, leaveNew: true, leftTracked });
  requireSnapshot(initial, `Fragment ${number}'s before snapshot`);
  const changes = rawChanges(now, initial);
  const alike = readAlike(changes, twoSpellings);
  if (alike.length) refuse(`Refusing to restore fragment ${number}: its way back changes ${READ_ALIKE}:`, alike);
  // Both entries of such a file read the one file on disk, so the way back would write it twice over.
  const doubled = Object.keys(changes).filter((path) => twoSpellings.has(pathKey(path)));
  if (doubled.length) refuse(`Refusing to restore fragment ${number}: its way back changes ${TWO_SPELLINGS}:`, doubled.flatMap((path) => shownIn(path, changes)));
  const nested = gitlinks(changes);
  if (nested.length) refuse(`Refusing to restore fragment ${number}: a patch cannot carry a nested repository's contents; set each by hand:`, nested);
  // Snapshots hash through clean filters, so a file can match the state restored from although a filter hides bytes that
  // the restore would overwrite.
  requireVisible(changes, `Refusing to restore fragment ${number}`, 'a restore');
  // Something the restore does not remove where it must put a file back would make git apply fail halfway, so it is
  // refused before anything is written.
  const blockedPaths = obstructed(changes);
  if (blockedPaths.length) refuse(`Refusing to restore fragment ${number}: something stands where it must put these back; move it aside first:`, blockedPaths);
  const back = patchBetween(now, initial, `fragment ${number}'s before snapshot`);
  if (back.length === 0) {
    console.log(`Fragment ${number}: the working tree already matches its initial state.`);
  } else {
    const temp = `${patchFile(number)}.restore`;
    writeFileSync(temp, back);
    let failure;
    try {
      writePatch(temp, changes);
    } catch (error) {
      failure = error;
    } finally {
      rmSync(temp, { force: true });
    }
    if (failure instanceof PartialWrite) refuse(`Fragment ${number}'s restore failed while git wrote its patch back, so ${PARTIAL}; inspect it before going on. Git's reason:`, [failure.message.trim()]);
    if (failure) refuse(`Refusing to restore fragment ${number}: its patch back does not apply to the working tree:`, [failure.message.trim()]);
    console.log(`Fragment ${number}: working tree restored to its initial state.`);
  }
  // No restore touches an untracked or staged new file, so what the fragment wrote there stays until the agent deletes it.
  // A file the initial snapshot holds is no new one, though the index no longer tracks it once the restore wrote it back.
  const initialNames = listing(['ls-tree', '-r', '-z', '--name-only', '--full-tree', initial], { env: storeEnv() }).filter(Boolean);
  const known = untrackedBefore([...untracked, ...initialNames]);
  // No script writes the index, so the advice names the git command that undoes what the fragment staged.
  report('files created since its before record, untracked or staged, left in place; delete the ones the fragment wrote, and unstage with git --literal-pathspecs rm --cached -- <file> those it staged',
    [...newUntracked(known), ...added].map(shellName));
  const byName = untrackedBefore(untracked.filter((name) => !name.endsWith('/')));
  report('files staged since its before record inside a folder it held untracked whole, which may be new, left in place; delete the ones the fragment wrote, and unstage with git --literal-pathspecs rm --cached -- <file> those it staged',
    staged.filter((name) => !byName(name)).map(shellName));
  report('files staged since its before record that the working tree held untracked by that name then, left as they are, since no snapshot reads them; unstage each with git --literal-pathspecs rm --cached -- <file>, and put back by hand any the fragment changed',
    staged.filter((name) => byName(name)).map(shellName));
  // A file of the initial snapshot that stood out of the index was refused before the restore, so each one here is a
  // file it wrote back where git rm or git mv had taken it out of the index and off the disk.
  report('files written back that the index no longer tracks, as after git rm or git mv during the fragment, so they stay untracked; track each again with git --literal-pathspecs add -- <file>, with -f for an ignored one',
    outsideIndex(initialNames).map(shellName));
  report('foreign tracked files left as they are', leftTracked);
}
