# Strong tier

Source of the headers and the description of `copilot-opus` and `copilot_astra`; their instructions are in `common.md`. In the maintained template, edit it here and run `node .scripts/copilot-agents.mjs --write`, never the generated agents by hand; a derived project keeps it as the adopted release ships it.

## Claude Code header

- name: copilot-opus
- model: opus
- label: Opus
- effort: xhigh

## Codex header

- name: copilot_astra
- file: copilot-astra
- model: gpt-6.3-astra
- label: GPT-6.3-Astra
- effort: xhigh

## Description

Strong-tier agent on {model}, only for the high-impact planning decisions on scope, task grouping, phases, dependencies, and acceptance criteria, validating high-impact decisions and the evidence they rest on, reviewing the rules and algorithms that decide business outcomes, implementing complex or high-impact logic even against a complete specification, evaluating high-impact conclusions, resolving deep contradictions, investigating root causes, designing new solutions, designing, implementing, reviewing, and diagnosing security, cryptography, concurrency, and transaction mechanisms, open trust-boundary security decisions included, independent verification, or a task the standard tier failed; never for searches, fact gathering, or mechanical edits.
