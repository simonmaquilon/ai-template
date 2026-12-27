// Helpers for the copilot-agents tests: the six generated agents as the clients read them, one pair per capability tier
// (a Claude Code agent and a Codex role that share their description and body), and a throwaway checkout of the generator.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '../copilot-agents.mjs';
import { ROOT, makeRepo } from './support.mjs';

export const PAIRS = [
  { tier: 'Fast', source: 'fast',
    claude: { file: '.claude/agents/haiku-xhigh.md', name: 'haiku-xhigh', model: 'haiku', label: 'Haiku' },
    codex: { file: '.codex/agents/astra-medium.toml', name: 'astra-medium', model: 'gpt-6.3-astra', label: 'GPT-6.3-Astra' } },
  { tier: 'Standard', source: 'standard',
    claude: { file: '.claude/agents/sonnet-xhigh.md', name: 'sonnet-xhigh', model: 'sonnet', label: 'Sonnet' },
    codex: { file: '.codex/agents/astra-high.toml', name: 'astra-high', model: 'gpt-6.3-astra', label: 'GPT-6.3-Astra' } },
  { tier: 'Strong', source: 'strong',
    claude: { file: '.claude/agents/opus-xhigh.md', name: 'opus-xhigh', model: 'opus', label: 'Opus' },
    codex: { file: '.codex/agents/astra-xhigh.toml', name: 'astra-xhigh', model: 'gpt-6.3-astra', label: 'GPT-6.3-Astra' } },
];
export const FILES = PAIRS.flatMap((pair) => [pair.claude.file, pair.codex.file]);
// A tier source holds the headers and the description of its tier; the body of all six agents is the one in common.md.
export const TIER_SOURCES = PAIRS.map((pair) => `.agents/copilots/${pair.source}.md`);
export const COMMON = '.agents/copilots/common.md';
export const SOURCES = [...TIER_SOURCES, COMMON];
export const SCRIPT = join(ROOT, '.scripts', 'copilot-agents.mjs');
export const readRepo = (path, root = ROOT) => readFileSync(join(root, path), 'utf8');

// The body every one of the six agents gets, as the specification gives it.
export const BODY = 'Complete the delegated task following the project instructions in your context. Take the specification, scope, and decisions you receive as fixed: do not rewrite them, delegate, open other subagents, or seek independent verification, and return questions and open decisions instead of asking the user. Make only the planning decisions your brief assigns to you, such as those on scope, task grouping, phases, dependencies, or acceptance criteria, and draft, split, consolidate, or review a plan or specification only from the decisions your brief fixes, even when the task is framed as documentation. Act on an authorization only as your brief quotes it, within its exact scope. Stay within the permissions you have. When a part of the task needs a decision or authorization your brief does not give you, reveals more impact than your brief states, or meets a high-impact contradiction your brief does not ask you to resolve, pause only that part and what depends on it, continue the independent work, and return the pending decision with its evidence; stop when nothing independent is left or the task cannot be done within its scope. Your final message is all the caller receives: keep it brief, with the evidence and file paths behind each conclusion, the checks you ran and their results, the failures, the changes you made, the open decisions, and the inferences still to confirm, and never include a secret value.';

// The description of each tier, with the hole {model} that each client fills with the label of its model.
export const DESCRIPTIONS = {
  Fast: "Fast-tier agent on {model} for defined, low-risk steps with a checkable result, sensitive areas included, such as creating or moving files, searches, gathering evidence, preparing data, running a known test, applying a split already defined, updating indexes, checking files, links, anchors, and identifier coverage, mechanical comparisons, single commands, mechanical or fully specified edits whose brief spells out every change, and version-control operations whose brief quotes the user's authorization; use it proactively. Never for planning decisions or for drafting plans.",
  Standard: 'Standard-tier agent on {model}, only for interpreting results, ordinary comparisons, diagnosing reproducible failures, and applying or reviewing changes of bounded scope and consequence, test writing included, drafting, splitting, consolidating, and reviewing plans and specifications from approved decisions, checking each claim against its source and that conditions, exceptions, and evidence are kept, or for a task the fast tier failed; never for searches, fact gathering, mechanical edits, complex or high-impact logic, or high-impact planning decisions.',
  Strong: 'Strong-tier agent on {model}, only for the high-impact planning decisions on scope, task grouping, phases, dependencies, and acceptance criteria, validating high-impact decisions and the evidence they rest on, reviewing the rules and algorithms that decide business outcomes, comparisons that evaluate business rules or high-impact decisions, implementing complex or high-impact logic even against a complete specification, evaluating high-impact conclusions, resolving deep contradictions, investigating root causes, designing new solutions, designing, implementing, reviewing, and diagnosing security, cryptography, concurrency, and transaction mechanisms, open trust-boundary security decisions included, independent verification, or a task the standard tier failed; never for searches, fact gathering, or mechanical edits.',
};

// Asserts that a long text is the one expected; a failure names where they first differ and quotes both there, instead of printing both whole.
export function sameText(actual, expected, label) {
  if (actual === expected) return;
  const found = [...expected].findIndex((char, i) => char !== actual[i]);
  const at = found < 0 ? expected.length : found;
  const from = Math.max(0, at - 20);
  assert.fail(`${label}: first differs at ${at}: got «${actual.slice(from, from + 60)}», expected «${expected.slice(from, from + 60)}»`);
}

// A Claude Code agent: the frontmatter fields and the prompt after it.
export function claude(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  assert.ok(match, 'the agent opens with a frontmatter block');
  const lines = match[1].split(/\r?\n/);
  const field = (key) => lines.find((line) => line.startsWith(`${key}:`))?.slice(key.length + 1).trim();
  return { name: field('name'), model: field('model'), effort: field('effort'), description: field('description'), body: match[2].trim() };
}

// A Codex role: one `key = "value"` line per field, as .codex/agents/ keeps them.
export function codex(text) {
  const field = (key) => {
    const match = new RegExp(`^${key} = "(.*)"$`, 'm').exec(text);
    assert.ok(match, `the role has a ${key} line`);
    return JSON.parse(`"${match[1]}"`);
  };
  return { name: field('name'), model: field('model'), effort: field('model_reasoning_effort'), description: field('description'), body: field('developer_instructions') };
}

// render() hands back a map from path to content.
export function rendered() {
  const result = render();
  assert.ok(result instanceof Map, 'copilot-agents.mjs exports render(), which returns a Map');
  return result;
}

// A checkout holding the generator, its sources, and the six agents, so that --write and --check act on copies and never on
// the repository's own .claude/ and .codex/.
export function copilotRepo(t) {
  for (const path of [SCRIPT, ...TIER_SOURCES.map((source) => join(ROOT, source))]) assert.ok(existsSync(path), `${path} exists`);
  const repo = makeRepo(t);
  for (const path of [...SOURCES, ...FILES]) repo.write(path, readRepo(path));
  return repo;
}

export const generator = (repo, ...args) => repo.script('copilot-agents.mjs', args);

// What a run printed, a file of the copy as it is on disk, and the file name a run gives for a path.
export const text = (result) => `${result.stdout}${result.stderr}`;
export const onDisk = (repo, path) => readRepo(path, repo.dir);
export const base = (path) => path.split('/').pop();

// A file of the copy: its bytes, its inode and its modification time in nanoseconds, so that a rewrite shows even when it writes the same bytes.
export function stamp(repo, path) {
  const stat = statSync(join(repo.dir, path), { bigint: true });
  return { text: onDisk(repo, path), ino: stat.ino, mtimeNs: stat.mtimeNs };
}

// Dates the files long ago, so that any later write moves their modification time, whatever the resolution of the file system.
export function age(repo, paths) {
  const past = new Date('2001-01-01T00:00:00Z');
  for (const path of paths) utimesSync(join(repo.dir, path), past, past);
}
