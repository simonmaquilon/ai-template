# Meta Guidelines

Read before editing `AGENTS.md`, an instruction module, a primary-reference or root `README.md` skeleton, template-owned `.readme/` documents, or an `.agents/template-*` file.

- Keep persistent agent rules in `AGENTS.md`, which holds the primary references, the core rules every request needs, and the routing table, and in the modules under `.agents/instructions/`.
- Give every module a routing entry in `AGENTS.md`, as an unindented list item, that states only when to load it, matching the module's scope line.
- Give each module a unique two-digit prefix used as a stable identifier, not a reading order; this file holds `01`, the template takes prefixes below `50`, a derived project numbers its own modules from `50`, and neither reuses a prefix it retired.
- Name each module for the decision area it governs; group subjects that load together, and split a module when part of it applies in cases where the rest does not, asking the user first when the split moves text the request does not cover.
- Keep `AGENTS.md` within 10 KB and each module within 16 KB, as `check-instructions.mjs` measures; when an addition would exceed them, ask the user before condensing, splitting, rewording, or moving text the request does not cover, and never drop an independent requirement.
- Write one operational decision per rule on a single line, and start a rule that applies only at some change levels by naming those levels.
- Avoid citing one module from another: a rule that needs another module's subject belongs in that module's routing condition or in `AGENTS.md`.
- Keep baseline rules independent of named tools, products, vendors, languages, and frameworks; state the required capability and resolve concrete tools through skills, configuration, and `.readme/`.
- When retiring a module, move the rules that must survive to their new owner and remove its routing entry.
- Before adding, materially editing, or retiring a rule, check the repository-declared agent tooling that cites or enforces it and update both in the same change.
- The maintained template is the repository whose `origin` points to the template repository that the template-adoption `.readme/` document records and whose `HEAD` tracks the template's CI workflow or CI document, whether or not it is still on disk; every other repository is a derived project, though the seal leaves alone any that tracks and holds them on disk, such as a fork or a clone of the template.
- A derived project keeps the version and the `.agents/template-manifest.json` it adopted, changes them only when adopting a newer release through the adoption procedure, and records each deliberate deviation from a baseline rule in its exceptions list, `template-exceptions.json` under `.agents/`, keyed by the sealed path it keeps, with the reason and a link to the project module that replaces it.
- In a derived project, change the exceptions list only with the user's approval, since each entry takes a file out of the seal.
- In a derived project, every manifest file that `.scripts/template-files.mjs` does not list as project-owned is sealed: change it in the template and adopt the release, because the template seal hook restores it and denies file-tool edits to it, except during an adoption or once the exceptions list names it.
- The client settings file the template ships is sealed too: a derived project keeps its own and each person's settings in the client's local settings file, and records the shipped file in the exceptions list only when it must change what the team shares.
- A derived project that routes modules of its own records `AGENTS.md` in the exceptions list, since their routing entries live there.
- Without a prior template commit, preserve a verifiable inherited version; start a new template with no inherited version at `1.0.0`, and never infer a release number when provenance is ambiguous.
- Keep template-maintenance findings, the template's own pending work, and the record of the template's own changes, out of the primary-reference skeletons that derived projects inherit; report them, or record them in a template-owned register when one is configured.
- Reserve `.readme/` prefixes `90` and above for documents the template ships, which derived projects inherit except the template-only ones, and make their own the few the template declares project-owned.
- Treat the Template Tooling section of `.docs/stack.md` as template-owned and replaced as a whole on adoption, its generated block following the project-owned `.agents/tool-versions.json`, and every other section as project-owned.
