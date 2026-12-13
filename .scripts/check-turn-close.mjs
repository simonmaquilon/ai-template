#!/usr/bin/env node
// Stop hook that gathers the checks of the end of a turn. It always exits 0 and prints at most one JSON on one line.
//   1. Background tasks (16-command-execution.md): background_tasks is a list of { id, type, status, description,
//      command? }; a shell or monitor task counts as alive unless its status is completed, failed, killed or stopped, so
//      a missing or unknown status is alive. Any other type, a missing or non-array field and invalid input say nothing.
//   2. Stray files (the .temp/ rule of AGENTS.md): untracked, not ignored files named null, nul, undefined or core, or
//      with the extension .log, .tmp, .orig or .rej, modified after the turn marker of check-file-length.mjs
//      (.temp/check-file-length/<session_id>), as check-observation.mjs counts; without a marker it says nothing.
//   3. The closing line (the closing-line rule of AGENTS.md): the last non-empty line of last_assistant_message outside
//      fenced code blocks and HTML comments, once ** is removed, starts with ✅, ⏳ or ❌, or starts with ❓ and ends in ?
//      or ？. A line with a bullet never does: it is an item of a status list, which AGENTS.md keeps apart from the closing
//      line.
// The first two only warn. The third blocks, with the brake of stop-brake.mjs that check-file-length.mjs uses, but with
// a state file of its own (.temp/check-file-length/<session_id>.close, not its <session_id>.stop), so the two hooks,
// which run in parallel, never spend each other's blocks: at most once in a turn, whatever stop_hook_active says, and
// without a turn marker only while stop_hook_active is not true; every other stop only warns. The reason ends with a
// token that turn-marker.mjs reads as a continuation prompt, so it never
// redoes the turn marker. All warnings share one systemMessage, which the client shows to the person and not to the
// model. Nothing is checked outside git or in another repository, such as a project nested in this one. SubagentStop is
// not covered because its background_tasks lists the tasks of the whole session, and Codex receives no background_tasks
// in its Stop input.

import { lstatSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { enterRepositoryRoot, git, readHookInput } from './hook-support.mjs';
import { mayBlock } from './stop-brake.mjs';
import { TURN_CLOSE_TOKEN } from './turn-marker.mjs';

const TYPES = new Set(['shell', 'monitor']);
const ENDED = new Set(['completed', 'failed', 'killed', 'stopped']);
const STRAY_NAMES = new Set(['null', 'nul', 'undefined', 'core']);
const STRAY_EXTENSIONS = new Set(['.log', '.tmp', '.orig', '.rej']);
const MARKERS = '.temp/check-file-length';
const LISTED = 10;
const RULE_16 = '.agents/instructions/16-command-execution.md';
const RULE_TEMP = 'AGENTS.md says "Keep temporary and ad-hoc artifacts in `.temp/`…"';
const RULE_CLOSING = "End every turn's final message with one closing line";

// A value as text, never throwing: a string as it is, nothing as empty, anything else as JSON, which fails only on a
// nesting too deep to write.
function asText(value) {
  if (typeof value === 'string') return value;
  try {
    return value == null ? '' : JSON.stringify(value);
  } catch {
    return '';
  }
}

// A value as one line of text, so it cannot split or reorder the message, or smuggle control characters into it.
const line = (value) => asText(value).replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, (c) => `\\u${c.codePointAt(0).toString(16).padStart(4, '0')}`).trim();

function aliveTasks(input) {
  const tasks = Array.isArray(input?.background_tasks) ? input.background_tasks : [];
  const alive = tasks.filter((task) => task && TYPES.has(task.type) && !ENDED.has(task.status));
  if (alive.length === 0) return null;
  const names = alive.slice(0, LISTED).map((task) => `${line(task.id)} (${line(task.type)}: ${line(task.description)})`).join('; ');
  const more = alive.length > LISTED ? ` and ${alive.length - LISTED} more` : '';
  return `Background tasks are still alive at the end of this turn: ${names}${more}. ${RULE_16} requires the agent to stop every background process it started before reporting.`;
}

const isStray = (path) => STRAY_NAMES.has(basename(path)) || STRAY_EXTENSIONS.has(extname(path).toLowerCase());

// The untracked, not ignored stray files modified after the turn marker of the session, from the repository root.
function strayFiles(session) {
  const marker = session ? lstatSync(join(MARKERS, session), { throwIfNoEntry: false }) : null;
  if (!marker?.isFile()) return null;
  const listing = git(['ls-files', '-z', '--others', '--exclude-standard']);
  if (listing === null) return null;
  const stray = listing.split('\0').filter((path) => path !== '' && isStray(path) && (lstatSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0) > marker.mtimeMs);
  if (stray.length === 0) return null;
  const shown = stray.slice(0, LISTED).map(line).join(', ');
  const more = stray.length > LISTED ? ` and ${stray.length - LISTED} more` : '';
  return `Untracked files that look like stray output: ${shown}${more}. ${RULE_TEMP}.`;
}

// The last non-empty line outside fenced code blocks and HTML comments, or null when there is none. Both rules are those
// of finalQuestions in plan-stop-questions.mjs. A run of three or more backticks or tildes after at most three spaces
// opens a block, and a run of the same character, at least as long as the opening one and followed by no text, closes
// it. A comment follows the HTML blocks of type 2 of CommonMark: a line outside a block that opens with at most three
// spaces and then <!-- starts one, which ends at the first line, the starting one included, that holds -->, and every
// line of it is hidden; a <!-- anywhere else in a line is plain text. A fence line inside a comment opens no block, and
// a comment inside a block is part of the block.
function lastLine(text) {
  let fence = '';
  let comment = false;
  let last = null;
  for (const row of text.split(/\r?\n/)) {
    const boundary = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(row);
    if (!comment && boundary) {
      if (!fence) fence = boundary[1];
      else if (boundary[1][0] === fence[0] && boundary[1].length >= fence.length && !boundary[2].trim()) fence = '';
      continue;
    }
    if (fence) continue;
    if (comment || /^ {0,3}<!--/.test(row)) {
      comment = !row.includes('-->');
      continue;
    }
    if (row.trim() !== '') last = row;
  }
  return last;
}

function validClosing(text) {
  const row = lastLine(text)?.trim().replaceAll('**', '').trim();
  if (!row) return false;
  return /^[✅⏳❌]/u.test(row) || (row.startsWith('❓') && /[?？]$/u.test(row));
}

const REASON = `The final message must end with one closing line. ${RULE_CLOSING} that starts with ✅ when the request is done, `
  + '⏳ when it waits on what it names, ❌ when it failed, naming what remains and the next step, '
  + 'or ❓ with a question ending in `?`. This rule is in AGENTS.md, section Language and responses. '
  + `Rewrite the complete final message, keeping everything it must carry, such as any open questions, with that line as its last line, outside any code block, and finish again. ${TURN_CLOSE_TOKEN}`;
const WARNING = 'The final message does not end with a closing line (✅, ⏳, ❌, or ❓ with a question ending in `?`), which AGENTS.md requires.';

// Each check fails alone: a hook that fails must never stop the agent.
const attempt = (check) => {
  try {
    return check();
  } catch {
    return null;
  }
};

const input = await readHookInput();
const root = attempt(enterRepositoryRoot);
if (root === null) process.exit(0);
const session = String(input?.session_id ?? '').replace(/[^\w-]/g, '_');
const warnings = [attempt(() => aliveTasks(input)), attempt(() => strayFiles(session))].filter(Boolean);
const message = typeof input?.last_assistant_message === 'string' ? input.last_assistant_message : '';
let block = false;
if (message.trim() !== '' && attempt(() => !validClosing(message))) {
  const active = input.stop_hook_active === true;
  block = session ? mayBlock(root, MARKERS, session, ['closing line'], !active, 'close') : !active;
  if (!block) warnings.push(WARNING);
}

const output = {};
if (block) {
  output.decision = 'block';
  output.reason = REASON;
}
if (warnings.length > 0) output.systemMessage = warnings.join(' ');
if (Object.keys(output).length > 0) console.log(JSON.stringify(output));
process.exit(0);
