# Standard tier

Source of the headers and the description of `sonnet-xhigh` and `astra-xhigh`; their instructions are in `common.md`. In the maintained template, edit it here and run `node .scripts/copilot-agents.mjs --write`, never the generated agents by hand; a derived project keeps it as the adopted release ships it.

## Claude Code header

- name: sonnet-xhigh
- model: sonnet
- label: Sonnet
- effort: xhigh

## Codex header

- name: astra-xhigh
- file: astra-xhigh
- model: gpt-6.3-astra
- label: GPT-6.3-Astra
- effort: xhigh

## Description

Standard-tier agent on {model}, only for interpreting results, ordinary comparisons, diagnosing reproducible failures, and applying or reviewing changes of bounded scope and consequence, test writing included, drafting, splitting, consolidating, and reviewing plans and specifications from approved decisions, checking each claim against its source and that conditions, exceptions, and evidence are kept, or for a task the fast tier failed; never for searches, fact gathering, mechanical edits, complex or high-impact logic, or high-impact planning decisions.
