# Strong tier

Source of the headers and the description of `opus-xhigh` and `astra-xhigh`; their instructions are in `common.md`. In the maintained template, edit it here and run `node .scripts/copilot-agents.mjs --write`, never the generated agents by hand; a derived project keeps it as the adopted release ships it.

## Claude Code header

- name: opus-xhigh
- model: opus
- label: Opus
- effort: xhigh

## Codex header

- name: astra-xhigh
- file: astra-xhigh
- model: gpt-6.3-astra
- label: GPT-6.3-Astra
- effort: xhigh

## Description

Strong-tier agent on {model}, only for the high-impact planning decisions on scope, task grouping, phases, dependencies, and acceptance criteria, validating high-impact decisions and the evidence they rest on, reviewing the rules and algorithms that decide business outcomes, comparisons that evaluate business rules or high-impact decisions, implementing complex or high-impact logic even against a complete specification, evaluating high-impact conclusions, resolving deep contradictions, investigating root causes, designing new solutions, designing, implementing, reviewing, and diagnosing security, cryptography, concurrency, and transaction mechanisms, open trust-boundary security decisions included, independent verification, or a task the standard tier failed; never for searches, fact gathering, or mechanical edits.
