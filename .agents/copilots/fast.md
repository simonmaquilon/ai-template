# Fast tier

Source of the headers and the description of `haiku-xhigh` and `astra-medium`; their instructions are in `common.md`. In the maintained template, edit it here and run `node .scripts/copilot-agents.mjs --write`, never the generated agents by hand; a derived project keeps it as the adopted release ships it.

## Claude Code header

- name: haiku-xhigh
- model: haiku
- label: Haiku
- effort: xhigh

## Codex header

- name: astra-medium
- file: astra-medium
- model: gpt-6.3-astra
- label: GPT-6.3-Astra
- effort: medium

## Description

Fast-tier agent on {model} for defined, low-risk steps with a checkable result, sensitive areas included, such as creating or moving files, searches, gathering evidence, preparing data, running a known test, applying a split already defined, updating indexes, checking files, links, anchors, and identifier coverage, mechanical comparisons, single commands, mechanical or fully specified edits whose brief spells out every change, and version-control operations whose brief quotes the user's authorization; use it proactively. Never for planning decisions or for drafting plans.
