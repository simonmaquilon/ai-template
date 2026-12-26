#!/usr/bin/env node
// Enforces the release rule of 12-version-control.md before a shell command runs: in the maintained template, a git
// push that publishes a tag and gh release create need the CI of their commit to have passed. It reads the agent
// client's hook input as check-destructive-push.mjs does, with the same readings and the same flags, and when
// release-command.mjs finds such a command, asks gh (release-ci.mjs) about the commit of the tag or release
// (release-target.mjs). A commit whose CI passed, or that has no active workflow, passes silently; one whose CI is
// pending, failed, missing, or unverified gets the user's confirmation as a permission decision on stdout in Claude
// Code, or, with --deny, which the Codex hook passes because Codex does not support asking, its reason on stderr with
// exit status 2. A command nested too deep, or with too many loads, to read is asked about or rejected the same way,
// without starting gh, since it may hide a release that the push hook, which follows no cd, reads and lets through. Any
// other command, and a command in another repository than the maintained template, pass silently without starting gh.

import { releaseCommands } from './release-command.mjs';
import { ciState } from './release-ci.mjs';
import { releaseTargets } from './release-target.mjs';
import { enterRepositoryRoot, governed, readHookInput } from './hook-support.mjs';
import { maintainedTemplate } from './template-files.mjs';

const CASES = {
  pending: 'is still running',
  failed: 'failed',
  none: 'has not started a run',
  unknown: 'could not be verified',
};

const input = await readHookInput();
const readings = input?.tool_name === 'PowerShell' ? [true] : process.argv.includes('--powershell') ? [true, false] : [false];
const cwd = typeof input?.cwd === 'string' ? input.cwd : process.cwd();
const text = [input?.tool_input?.command ?? []].flat().join(' ');

let findings = null;
try {
  findings = releaseCommands(input?.tool_input?.command, { readings, cwd });
} catch {
  // The command could not be read, so it may hide a release: findings stays null, and the hook asks or rejects it.
}

// Why the command needs the user's confirmation, or null when it does not.
function reason() {
  if (!findings) return '12-version-control.md: the release guard could not read this command; split it into simpler commands.';
  const states = new Map();
  for (const { kind, name, sha } of releaseTargets(findings)) {
    if (!states.has(sha)) states.set(sha, sha ? ciState(sha) : 'unknown');
    const state = states.get(sha);
    if (!(state in CASES)) continue;
    const what = kind === 'release' ? `gh release create publishes release ${name}` : `this git push publishes ${name ? `tag ${name}` : 'tags'}`;
    return `12-version-control.md: ${what} (commit ${sha ? sha.slice(0, 7) : 'unresolved'}), but the CI of that commit ${CASES[state]}; ` +
      'wait for the CI to pass or get the user\'s explicit authorization.';
  }
  return null;
}

if (findings?.length !== 0 && governed(text, cwd) && enterRepositoryRoot() && maintainedTemplate().maintained) {
  const message = reason();
  if (message && process.argv.includes('--deny')) {
    console.error(message);
    process.exit(2);
  }
  if (message) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: message } }));
}
