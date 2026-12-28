import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { BODY, COMMON, DESCRIPTIONS, FILES, PAIRS, TIER_SOURCES, claude, codex, readRepo, rendered, sameText } from './copilot-agents-fixture.mjs';
import { ROOT } from './support.mjs';

// Each tier declares one agent per client (13-agent-tooling.md), and both share their description, so the description of a tier lives once, in a source
// under .agents/copilots/, and the body of all six agents lives once, in common.md; .scripts/copilot-agents.mjs generates the Claude Code agent and the
// Codex role from them.
const SENTENCE = 'Complete the delegated task following the project instructions in your context.';
const AGENTS = PAIRS.flatMap((pair) => [['claude', pair, pair.claude], ['codex', pair, pair.codex]]);
const load = (kind, agent) => (kind === 'claude' ? claude : codex)(readRepo(agent.file));

test('each capability tier has one common source under .agents/copilots/', () => {
  for (const source of TIER_SOURCES) assert.ok(existsSync(join(ROOT, source)), source);
});

// The body of a delegated task is the same for every tier and client, so it is written once, apart from the tiers (13-agent-tooling.md, the shared sources).
test('the body of the six agents has one shared source, common.md', () => {
  assert.ok(existsSync(join(ROOT, COMMON)), COMMON);
  assert.ok(readRepo(COMMON).includes(BODY), 'common.md holds the body of the specification verbatim');
});

// A tier source holds the headers of its two clients and its description, and no body: a body kept beside the shared one would drift from it.
for (const source of TIER_SOURCES) {
  test(`${source} keeps its header and description sections and has no body section`, () => {
    const headings = readRepo(source).split(/\r?\n/).filter((line) => line.startsWith('## '));
    assert.deepEqual(headings, ['## Claude Code header', '## Codex header', '## Description']);
  });
}

// A source edited without regenerating, or an agent edited by hand, must show up as a difference: the six files are exactly what the generator renders.
test('render() returns the six agents by relative path', () => {
  assert.deepEqual([...rendered().keys()].sort(), [...FILES].sort());
});

for (const path of FILES) {
  test(`${path} is byte for byte what render() generates`, () => {
    assert.equal(rendered().get(path), readRepo(path));
  });
}

// The effort belongs to the header of each client, in its effort parameter and in the name built from it, and never to the text a delegating session
// reads (the description) or the prompt. The term «high-impact» names no effort.
for (const [kind, , agent] of AGENTS) {
  test(`${agent.file} mentions the effort only in its name and effort header lines, never in the description or the instructions`, () => {
    const { description, body, effort } = load(kind, agent);
    const mention = new RegExp(`effort|\\b${effort}\\b(?!-impact)`, 'i');
    assert.doesNotMatch(description, mention);
    assert.doesNotMatch(body, mention);
    const header = kind === 'claude' ? [`name: ${agent.name}`, `effort: ${effort}`] : [`name = "${agent.name}"`, `model_reasoning_effort = "${effort}"`];
    assert.deepEqual(readRepo(agent.file).split(/\r?\n/).filter((line) => mention.test(line)), header);
  });

  test(`${agent.file} opens its instructions with the delegated-task sentence`, () => {
    assert.ok(load(kind, agent).body.startsWith(SENTENCE));
  });

  // Every agent gets the body of common.md and nothing else, whatever its tier or client.
  test(`${agent.file} has exactly the body of common.md as its instructions`, () => {
    sameText(load(kind, agent).body, BODY, agent.file);
  });
}

// The model stays in the description. It tells the Claude Code tiers apart; the Codex agents share one, so the tier prefix and the name tell them apart.
for (const [kind, pair, agent] of AGENTS) {
  test(`${agent.file} names ${agent.label} once in its description, as the ${pair.tier.toLowerCase()}-tier agent`, () => {
    const { description } = load(kind, agent);
    assert.ok(description.startsWith(`${pair.tier}-tier agent on ${agent.label}`), description.slice(0, 60));
    assert.equal(description.split(agent.label).length - 1, 1);
    assert.ok(!description.includes('{model}'), 'the model hole of the source is filled');
  });

  // The description is what tells a delegating session which tier fits a task by the impact of its decision (14-delegation.md), so each tier's own text is fixed.
  test(`${agent.file} has the description of the ${pair.tier.toLowerCase()} tier, with its model label`, () => {
    sameText(load(kind, agent).description, DESCRIPTIONS[pair.tier].replace('{model}', agent.label), agent.file);
  });
}

for (const pair of PAIRS) {
  test(`.agents/copilots/${pair.source}.md holds the description of the ${pair.tier.toLowerCase()} tier, with its {model} hole`, () => {
    assert.ok(readRepo(`.agents/copilots/${pair.source}.md`).split(/\r?\n/).includes(DESCRIPTIONS[pair.tier]));
  });

  // A tier source says which two agents it feeds; astra-high and astra-xhigh changed tier and still exist, so only its text shows a line left at the old one.
  test(`.agents/copilots/${pair.source}.md names the two agents of the ${pair.tier.toLowerCase()} tier`, () => {
    const named = `Source of the headers and the description of \`${pair.claude.name}\` and \`${pair.codex.name}\``;
    assert.ok(readRepo(`.agents/copilots/${pair.source}.md`).includes(named), named);
  });
}

// A declared agent changes only through the shared sources (13-agent-tooling.md), which now include common.md besides each tier's source.
test('13-agent-tooling.md has a declared agent changed only through the shared sources, regenerating every client from them', () => {
  const rules = readRepo('.agents/instructions/13-agent-tooling.md').split('\n').filter((line) => line.startsWith('- In the maintained template, change a declared agent'));
  assert.deepEqual(rules, ["- In the maintained template, change a declared agent only through the shared sources, regenerating every client's definition from them."]);
});

// Both clients of a tier get the same text, and only the label of the model and the header differ.
for (const pair of PAIRS) {
  test(`${pair.tier} tier: both clients keep their name and model in the header`, () => {
    for (const kind of ['claude', 'codex']) {
      const { name, model } = load(kind, pair[kind]);
      assert.deepEqual({ name, model }, { name: pair[kind].name, model: pair[kind].model });
    }
  });

  test(`${pair.tier} tier: the descriptions are identical but for the model label, and the instructions are identical`, () => {
    const [c, x] = [load('claude', pair.claude), load('codex', pair.codex)];
    const hole = (agent, text) => text.split(agent.label).join('{model}');
    assert.equal(hole(pair.claude, c.description), hole(pair.codex, x.description));
    assert.ok(c.description.includes(pair.claude.label) && x.description.includes(pair.codex.label));
    assert.ok(c.body.length > 0);
    assert.equal(c.body, x.body);
  });
}

// The strong tier designs the open trust-boundary security decisions (14-delegation.md), so its description, in both clients, says so.
test('the strong-tier descriptions name the open trust-boundary security decisions', () => {
  for (const [kind, , agent] of AGENTS.filter(([, pair]) => pair.tier === 'Strong')) {
    assert.ok(load(kind, agent).description.includes('open trust-boundary security decisions'), agent.file);
  }
});

// The strong tier takes the high-impact planning decisions and the standard tier drafts plans from approved decisions (14-delegation.md), so the strong
// descriptions name those decisions, the standard ones the drafting, with the decisions only after a «never», and the fast ones planning only after a «Never».
test('the strong-tier descriptions take the high-impact planning decisions, the standard ones draft plans, and the fast ones apply defined splits', () => {
  for (const [kind, pair, agent] of AGENTS) {
    const { description } = load(kind, agent);
    if (pair.tier === 'Strong') assert.ok(description.includes('only for the high-impact planning decisions on scope, task grouping, phases'), agent.file);
    if (pair.tier === 'Standard') {
      assert.ok(description.includes('drafting, splitting, consolidating, and reviewing plans and specifications from approved decisions'), agent.file);
      assert.match(description, /; never[^.;]*high-impact planning decisions\.$/, agent.file);
    }
    if (pair.tier !== 'Fast') continue;
    assert.ok(description.includes('applying a split already defined, updating indexes'), agent.file);
    for (const { index } of description.matchAll(/planning/g)) assert.match(description.slice(0, index), /never[^.]*$/i, agent.file);
  }
});

// The generated agents are checked with the template's other checks, so a source edited without regenerating fails the run.
test('run-checks.mjs registers one step that runs copilot-agents.mjs --check', () => {
  const steps = readRepo('.scripts/run-checks.mjs').split('\n').filter((line) => /^\s*\[/.test(line) && line.includes('copilot-agents.mjs'));
  assert.equal(steps.length, 1);
  assert.ok(steps[0].includes("'--check'"), steps[0]);
  assert.ok(!steps[0].includes('--write'), 'the check step never rewrites');
  assert.ok(steps[0].includes('run.status === 0'), 'the step passes on the exit status');
});
