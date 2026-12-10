#!/usr/bin/env node
// Reminds the model, on every turn, to apply the core rules of AGENTS.md, restates
// its working rule that the session only orchestrates and delegates all execution, and
// lists the paths of the instruction modules its routing table routes to, so
// the rule to load each one whose condition matches the request stays in view;
// AGENTS.md itself states when each applies. Reads AGENTS.md on every run, so the reminder never
// drifts from the table, and keeps no state. Prints plain text, which the agent
// clients add to the model's context; prints nothing without routing entries,
// outside git, or in another repository, such as an independent project nested
// in this one.
//
//   node .scripts/remind-instructions.mjs

import { existsSync, readFileSync } from 'node:fs';
import { enterRepositoryRoot } from './hook-support.mjs';

const ROUTING_ENTRY = /^- `(\d+-[\w-]+\.md)`:/gm;

if (!enterRepositoryRoot() || !existsSync('AGENTS.md')) process.exit(0);
const entries = [...readFileSync('AGENTS.md', 'utf8').matchAll(ROUTING_ENTRY)];
if (entries.length === 0) process.exit(0);

const paths = entries.map(([, name]) => `.agents/instructions/${name}`);
console.log('Instruction routing (AGENTS.md): apply its core rules on every turn; before acting, load every module '
  + 'below whose condition matches this request; AGENTS.md states when each applies. Delegation (AGENTS.md working '
  + 'rules): when the client offers subagents, the session only converses, plans, writes specifications and briefs, '
  + 'reads subagent reports, handles approvals and questions to the user, and reports; delegate every read, search, '
  + 'command, edit, test, and check, including checking what subagents return, starting at the fast tier, '
  + 'except what the delegation module keeps in the session.'
  + `\n${paths.join('\n')}`);
