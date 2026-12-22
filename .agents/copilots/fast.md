# Fast tier

Source of the headers and the description of `copilot-haiku` and `copilot_terra`; their instructions are in `common.md`. In the maintained template, edit it here and run `node .scripts/copilot-agents.mjs --write`, never the generated agents by hand; a derived project keeps it as the adopted release ships it.

## Claude Code header

- name: copilot-haiku
- model: haiku
- label: Haiku
- effort: xhigh

## Codex header

- name: copilot_terra
- file: copilot-terra
- model: gpt-6.1-terra
- label: GPT-6.1-Terra
- effort: xhigh

## Description

Fast-tier agent on {model} for defined, low-risk steps with a checkable result, sensitive areas included, such as creating or moving files, searches, gathering evidence, preparing data, running a known test, applying a split already defined, updating indexes, checking files, links, anchors, and identifier coverage, single commands, mechanical or fully specified edits whose brief spells out every change, and version-control operations whose brief quotes the user's authorization; use it proactively. Never for planning decisions or for drafting plans.
