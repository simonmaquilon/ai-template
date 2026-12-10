// Reads, for check-plan-stop.mjs, the plans prompt-plan keeps under .temp/plans/: which ones an execution touched
// since a moment, and what in each still keeps that execution from ending under the skill's Ending an execution rule
// (prompt-plan, references/execution.md). Every file is read without following a symlink, since a sandboxed command
// can write .temp/ while the hook runs outside the sandbox.

import { closeSync, constants, fstatSync, lstatSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { inFolder, openRegular } from './safe-fs.mjs';
import { answeredMarks, namedFragments, openLines, withoutMarks } from './plan-stop-questions.mjs';

export const PLANS = '.temp/plans';
export const UNREADABLE = Symbol('unreadable');
const MAX_BYTES = 1024 * 1024;
// A row of build/00-index.md, as record.mjs finds it: its first cell links NN-<slug>.md, its last cell is the status.
const ROW = /^\s*\|[^|]*\]\((?:\.\/)?(\d{2})-[^)/]*\.md\)/;
const STATUS = /\|[ \t]*`?(pending|failed|blocked|done)`?[ \t]*\|[ \t\r]*$/;
// What an execution writes: time.mjs, the report and final run, the index that record.mjs updates, and patch records.
const WRITTEN = ['review/times.log', 'review/report.md', 'review/final-run.json', 'build/00-index.md', 'patch'];

const planPath = (root, plan, ...rest) => join(root, ...PLANS.split('/'), plan, ...rest);
const mtime = (path) => lstatSync(path, { throwIfNoEntry: false })?.mtimeMs ?? -1;

// A plan file's text: null when it does not exist, UNREADABLE when it is no regular file of at most MAX_BYTES or a
// symlink leads anywhere on the way to it.
export function readPlanFile(root, plan, path) {
  const segments = path.split('/');
  const name = segments.pop();
  try {
    const text = inFolder(root, [PLANS, plan, ...segments].join('/'), false, () => {
      if (!lstatSync(name, { throwIfNoEntry: false })) return null;
      const fd = openRegular(name, constants.O_RDONLY);
      try {
        const { size } = fstatSync(fd);
        if (size > MAX_BYTES) return UNREADABLE;
        const buffer = Buffer.alloc(size);
        let read = 0;
        for (let count = 1; read < size && count > 0; read += count) count = readSync(fd, buffer, read, size - read, read);
        return buffer.subarray(0, read).toString('utf8');
      } finally {
        closeSync(fd);
      }
    });
    return text === undefined ? UNREADABLE : text;
  } catch (error) {
    return error.code === 'ENOENT' ? null : UNREADABLE;
  }
}

// The plan folders under .temp/plans/, in order; a missing folder holds none.
export function planFolders(root) {
  try {
    return readdirSync(join(root, ...PLANS.split('/')), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

// Whether the plan's execution has started, which time.mjs marks with review/times.log.
export const started = (root, plan) => lstatSync(planPath(root, plan, 'review', 'times.log'), { throwIfNoEntry: false })?.isFile() === true;

// Whether an execution wrote any of the plan's files at or after `since`, a time in milliseconds.
export const touchedSince = (root, plan, since) => WRITTEN.some((path) => mtime(planPath(root, plan, ...path.split('/'))) >= since);

// The last line of review/times.log, or '' when it has none.
export function lastTime(root, plan) {
  const times = readPlanFile(root, plan, 'review/times.log');
  return typeof times === 'string' ? times.split('\n').filter(Boolean).at(-1) ?? '' : '';
}

// Whether a line of times.log opens work on a fragment or coordination outside one.
export const opensWork = (line) => /^\S+\t(?:\d{2}|work)\t/.test(line);

export const hasCurrentEvidence = (root, plan) => ['check/report.mjs', 'review/final-run.json']
  .some((path) => readPlanFile(root, plan, path) !== null);

// The fragments whose patch/NN.before, which record NN after removes, was written at or after `since` and before `until`.
function openedBetween(root, plan, since, until) {
  const patch = planPath(root, plan, 'patch');
  const names = lstatSync(patch, { throwIfNoEntry: false })?.isDirectory() ? readdirSync(patch) : [];
  return names.map((name) => /^(\d{2})\.before$/.exec(name)?.[1]).filter(Boolean)
    .filter((number) => mtime(join(patch, `${number}.before`)) >= since && mtime(join(patch, `${number}.before`)) < until);
}

const clip = (line) => {
  const text = withoutMarks(line).trim().replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ');
  const points = [...text];
  return points.length > 200 ? `${points.slice(0, 199).join('')}\u2026` : text;
};

// What keeps the plan's execution from ending, one line each, or the paths that could not be read. For a subagent,
// `agent` gives when it started and when the next subagent of its session started: only the fragments whose before
// record it opened between the two count, never the report's lines, since the coordinator alone writes the report, itself or through one delegate at a time when its governing instructions require delegation.
export function openItems(root, plan, agent, questions, answered = new Set()) {
  const index = readPlanFile(root, plan, 'build/00-index.md');
  const report = readPlanFile(root, plan, 'review/report.md');
  const unreadable = [['build/00-index.md', index], ['review/report.md', report]].filter(([, text]) => text === UNREADABLE);
  if (unreadable.length > 0) return { unreadable: unreadable.map(([path]) => path) };
  const rows = (index ?? '').split('\n').flatMap((line) => {
    const status = ROW.test(line) && STATUS.exec(line);
    return status ? [{ number: ROW.exec(line)[1], status: status[1] }] : [];
  });
  const ids = new Set(questions.map(({ id }) => id).filter(Boolean));
  const named = new Set(questions.map(({ fragment }) => fragment).filter(Boolean));
  // A line closes with the mark of its own identifier, when the hook holds an answered receipt for it; a line with no
  // identifier of its own closes with none.
  const closes = ({ id, line }) => id !== undefined && answeredMarks(line).some((mark) => id === mark && answered.has(mark));
  const lines = openLines(report ?? '').filter((open) => !closes(open));
  const idCounts = new Map();
  for (const { id } of lines) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  // Lines that share an identifier are one item: the first is listed, with how many more repeat it.
  const unasked = [];
  const first = new Map();
  for (const { id, pending, line, at } of lines) {
    if (ids.has(id) && idCounts.get(id) === 1) {
      if (pending) for (const number of namedFragments(line)) named.add(number);
    } else if (!agent && first.has(id)) {
      first.get(id).more++;
    } else if (!agent) {
      const item = { id, more: 0, text: `review/report.md:${at + 1}: ${clip(line)}` };
      unasked.push(item);
      if (id) first.set(id, item);
    }
  }
  const items = [];
  const remaining = rows.filter((row) => row.status !== 'done' && !named.has(row.number));
  if (agent) {
    const own = new Set(openedBetween(root, plan, agent.since, agent.until));
    const left = remaining.filter((row) => own.has(row.number));
    if (left.length > 0) items.push(`build/00-index.md: fragment ${left.map((row) => `${row.number} (${row.status})`).join(', ')}, whose before record this subagent opened, is not done and has no final handoff`);
  } else {
    const stopped = rows.findIndex((row) => row.status === 'failed' || row.status === 'blocked');
    const eligible = stopped === -1 ? rows : rows.slice(0, stopped);
    const pending = eligible.filter(({ number, status }) => status === 'pending' && !named.has(number));
    if (pending.length > 0) items.push(`build/00-index.md: fragments pending and missing a final question: ${pending.map(({ number }) => number).join(', ')}`);
    for (const { number, status } of remaining) {
      if (status !== 'pending') items.push(`build/00-index.md: fragment ${number} is ${status} and missing a final question`);
    }
  }
  const repeats = ({ id, more, text }) => (more > 0 ? `${text} (and ${more} more open ${more === 1 ? 'line' : 'lines'} repeat ${id})` : text);
  return { items: [...items, ...unasked.map(repeats)] };
}
