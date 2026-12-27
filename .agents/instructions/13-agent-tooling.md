# Agent Tooling

Read before changing client settings, tool servers, hooks, language servers, vendored skills, or declared agents.

- Discover every agent client and tooling file the repository declares before editing any, apply each change to every client it affects or state which were left out and why, and keep tooling working on every supported operating system or document the exclusion in that tooling's `.readme/` document.
- Treat an external tool server, plugin, language server, or vendored skill as a third-party dependency, pinned as far as its lockfile or client configuration allows unless its `.readme/` document records following upstream.
- Before invoking or accepting a new or updated skill or plugin, review the pre-approvals, hooks, and permissions it grants itself or its installer writes, raise each as an open decision, and record each accepted one, with what it allows, in the agent-skills `.readme/` document.
- Keep server identities, file types, binaries, installation commands, and runtime requirements in configuration and `.readme/`, and their versions in `.docs/stack.md` or the file its generated tooling block reads, never in instruction files.
- Give every repository-declared hook the rule it enforces, from an instruction file or from the repository-owned skill it serves, cite that rule in its message, and register it in the agent-hooks `.readme/` document, registering a third-party hook as a declared exception.
- Once authorized, declare a command the sandbox cannot confine through the client's documented exemption mechanism; when the client has none, report the gap instead of widening session limits.
- Declare one agent per capability tier for each client and map them in the agent-subagents `.readme/` document; order the tiers by model capability, from fast to strong, and by effort between tiers that share a model, and otherwise set each agent's effort apart from that order, leave the session's model and effort free of the tier order, since it only orchestrates, and keep each agent's prompt to a pointer to the inherited instructions, the limits of a delegated task, and what its final message returns.
- In a derived project, record in a `.readme/` document of its own, with a prefix below `90`, whatever a rule of this module has recorded in a template document that is sealed for it.
- In the maintained template, change a declared agent only through the shared sources, regenerating every client's definition from them.
