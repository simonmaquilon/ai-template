#!/usr/bin/env node
// Generates the agents that 13-agent-tooling.md declares, one per capability tier for each client, from the shared sources under
// .agents/copilots/. A tier source, fast.md, standard.md or strong.md, holds the header of each client (its name, model, the label of
// the model that fills {model} in the description, and the effort, the only place the effort is written) and the description with its
// {model} hole, which both clients of the tier share. common.md holds the instructions, the one body of all six agents; a tier source
// that holds an Instructions section is rejected. From them this script renders the Claude Code agent under .claude/agents/ and the
// Codex role under .codex/agents/, so each text is edited once. A client's header is the list under its "Claude Code header" or "Codex
// header" heading; "Description" and "Instructions" are the text under their headings. Paths come from the location of this script, so it
// runs from any directory. Importing it renders nothing and writes nothing: only render() is exported, and the modes run only when it
// is started as a script. Exit status: 0 on success, 1 on an agent out of date, a source it cannot read or that breaks these rules, or
// a failed write, 2 on misuse.
//
//   node .scripts/copilot-agents.mjs --write   write the six agents from their sources; the directories it writes are
//                                              outside what the sandbox lets a command write, so it runs outside it
//   node .scripts/copilot-agents.mjs --check   exit 1 and name each agent that is missing or differs from what --write
//                                              would write; it only reads

import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TIERS = ['fast', 'standard', 'strong'];
const COMMON = '.agents/copilots/common.md';
const CLIENTS = {
  claude: { heading: 'Claude Code header', keys: ['name', 'model', 'label', 'effort'] },
  codex: { heading: 'Codex header', keys: ['name', 'file', 'model', 'label', 'effort'] },
};
// A value that becomes part of a path or a bare header value, so it cannot hold a separator or a space.
const TOKEN = /^[A-Za-z0-9][\w.-]*$/;
// A control character, a byte-order mark or noncharacter YAML forbids, or a line break YAML reads.
const CONTROL = /[\0-\x1f\x7f-\x9f\u2028\u2029\ufeff\ufffe\uffff]/;
// Whether YAML reads a text as one plain scalar, as the Claude Code description is written.
const plain = (text) => !/^[\s\-?:,[\]{}#&*!|>'"%@`]|: | #|[:\s]$|[\0-\x1f\x7f-\x9f\u2028\u2029\ufeff\ufffe\uffff]/.test(text);
const toml = (value) => JSON.stringify(value).replace(/\x7f/g, '\\u007f');

function fail(message, status = 1) {
  console.error(message);
  process.exit(status);
}

const read = (path) => { try { return readFileSync(join(ROOT, path), 'utf8'); } catch { return null; } };

// The text under each "## " heading of a source, by heading.
function sections(text) {
  return new Map(text.split(/^## /m).slice(1).map((part) => {
    const [title, ...lines] = part.split(/\r?\n/);
    return [title.trim(), lines.join('\n').trim()];
  }));
}

// The "- key: value" lines of a client's header, which must hold every key of the client and a safe value for each token.
function header(client, text, source) {
  // Split on \n alone, so that a line break YAML reads stays in the value, where CONTROL rejects it, and does not end it silently.
  const lines = text.split('\n').map((line) => /^- (\w+): (.+)$/s.exec(line)).filter(Boolean);
  const fields = Object.fromEntries(lines.map(([, key, value]) => [key, value.trim()]));
  for (const key of CLIENTS[client].keys) {
    if (!fields[key]) throw new Error(`${source}: the ${CLIENTS[client].heading} has no ${key}`);
    if (CONTROL.test(fields[key])) throw new Error(`${source}: the ${key} of the ${CLIENTS[client].heading} holds a control character`);
    if (key !== 'label' && !TOKEN.test(fields[key])) throw new Error(`${source}: ${key} "${fields[key]}" is not a plain name`);
  }
  return fields;
}

// The sections of a source, which must be readable.
function sourceParts(source) {
  const text = read(source);
  if (text === null) throw new Error(`${source} is missing or unreadable`);
  return sections(text);
}

// The Instructions section of common.md, which every agent gets as its body.
function instructions() {
  const body = sourceParts(COMMON).get('Instructions');
  if (!body) throw new Error(`${COMMON} needs an Instructions section`);
  return body;
}

function agents(tier, body) {
  const source = `.agents/copilots/${tier}.md`;
  const parts = sourceParts(source);
  if (parts.has('Instructions')) throw new Error(`${source} holds an Instructions section, which only ${COMMON} may hold`);
  const description = parts.get('Description');
  if (!description) throw new Error(`${source} needs a Description section`);
  if (!description.includes('{model}') || description.includes('\n')) throw new Error(`${source}: the description is one line that holds {model}`);
  const one = (client) => {
    const fields = header(client, parts.get(CLIENTS[client].heading) ?? '', source);
    const named = description.replaceAll('{model}', fields.label);
    if (client === 'claude' && !plain(named)) throw new Error(`${source}: the description is not a plain YAML scalar`);
    return { fields, description: named };
  };
  const [claude, codex] = [one('claude'), one('codex')];
  return [
    [`.claude/agents/${claude.fields.name}.md`, '---\n' +
      `name: ${claude.fields.name}\ndescription: ${claude.description}\nmodel: ${claude.fields.model}\neffort: ${claude.fields.effort}\n` +
      `disallowedTools: Agent\n---\n${body}\n`],
    [`.codex/agents/${codex.fields.file}.toml`,
      `name = ${toml(codex.fields.name)}\ndescription = ${toml(codex.description)}\nmodel = ${toml(codex.fields.model)}\n` +
      `model_reasoning_effort = ${toml(codex.fields.effort)}\ndeveloper_instructions = ${toml(body)}\n`],
  ];
}

// The six agents as a map from their path, relative to the repository root, to the content --write gives them.
export function render() {
  const body = instructions();
  return new Map(TIERS.flatMap((tier) => agents(tier, body)));
}

function main([mode, ...rest]) {
  if (!['--write', '--check'].includes(mode) || rest.length > 0) fail('Usage: node .scripts/copilot-agents.mjs --write | --check', 2);
  let stale;
  try {
    // The agents whose file is missing or differs from the rendered content.
    stale = [...render()].filter(([path, content]) => read(path) !== content);
  } catch (error) {
    fail(error.message);
  }
  if (mode === '--check') {
    if (stale.length === 0) return;
    fail(`Out of date, regenerate with node .scripts/copilot-agents.mjs --write:\n${stale.map(([path]) => path).join('\n')}`);
  }
  for (const [path, content] of stale) {
    try {
      writeFileSync(join(ROOT, path), content);
    } catch (error) {
      fail(`Cannot write ${path}: ${error.message}; run --write outside the sandbox`);
    }
    console.log(`Wrote ${path}`);
  }
  if (stale.length === 0) console.log('The agents already match their sources');
}

// Runs only when started as a script, so that importing render() does not run it, whatever arguments the importer was given.
const started = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (started()) main(process.argv.slice(2));
