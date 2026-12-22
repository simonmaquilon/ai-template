# Change Workflow

Read before planning or editing a normal or risk change, and whenever its criteria, contracts, or scope must change.

- Locate the affected code through the project's code index or language server when it has one, otherwise through scoped searches, then reconcile it with the relevant project documentation and the official documentation of the APIs involved.
- For a new project or missing source, start from the available requirements, configuration, and approved technology choices without requiring an index or an installation.
- Before the first edit, state the affected scope, its evidence, and the skills or tools selected, and repeat discovery for any scope the work later expands into.
- For a new or expanded capability, assess data, contracts, shared logic, user surfaces, localization, configuration, access rules, failure modes, observability, compatibility, performance, recovery, tests, and documentation, load the module of each affected area, and state the affected areas and material exclusions.
- Sweep every usage of a changed name, symbol, key, schema, or contract, including consumers, tests, fixtures, generated files, translations, styles, and documentation, starting from index or language-server references and completing them with scoped literal searches.
- Before the first edit, write the specification in the conversation: the objective, the acceptance criteria, the exclusions a reader could expect included, and the contracts and data affected, stating none when none are.
- State each criterion as an observable outcome of a given input or state, never as an implementation step or an unverifiable quality, and name the check that proves it: an automated test, a command, or a runtime observation with its route, state, and viewport.
- When the change touches a web surface and `.docs/plan.md` records the adoption of the agent-operated browser capability, include a criterion whose check is a runtime observation of that surface in the running application, with its route, state, and viewport.
- Derive criteria from the request and, where the change touches them, from `.docs/product.md`, the observable criteria of `.docs/design.md`, and the `.docs/backlog.md` entry being delivered; a criterion that contradicts them is an open decision.
- Name the `.docs/coverage.md` requirement or journey each criterion covers when the register records one.
- Read active entries in `.docs/bugs.md` first, and consult closed entries only for a known ID or a relevant regression.
- When reserving a new bug ID, check identifiers in both sections to avoid reuse without reading closed evidence.
- Risk: also state as preservation criteria, each with its check, the working behavior the change can affect, including the callers found in discovery and relevant fixes `.docs/bugs.md` records for the area, including closed fixes; when the change extends or reorders that behavior, state the expected result after the change.
- Risk: record the task's base revision and authorized paths in the specification.
- Do not edit until every criterion names its check, no material decision is open, and the specification contradicts none of its sources.
- Keep the specification in the conversation; write a separate plan only when the user asks for one, under `.temp/plans/`.
- In a client with a native plan tool, use it for multi-step tasks to track the steps a plan, specification, or brief already fixes, keeping their state up to date; simple tasks need no plan, and when the tool is unavailable continue normally without blocking or claiming to have used it.
- When a file's size or line limit leaves no room for an in-scope addition, place it where it belongs and room exists, a new file included, or ask the user, never condensing, splitting, rewording, or moving content the request does not cover to make room.
- When implementation or verification shows that a criterion, a contract, or the scope must change, stop editing that behavior and have the specification revised; ask before a revision that drops or weakens a criterion the user stated, widens the scope, or changes an external contract, and state every other revision.
- Before ending a turn on a requested change that stays open, with a criterion not verified or awaiting the user's own check, record or update its `.docs/backlog.md` item under the identifier its row will take; a defect in delivered behavior goes to `.docs/bugs.md` and a vulnerability to `.docs/security.md` instead.
- Before closing a requested change whose criteria are verified, record it in `.docs/changes.md`, unless it delivers only an unidentified part of a `.docs/backlog.md` item, which gets its row when the item is complete, or a bug or vulnerability entry records its whole delivery.
- Give that row the identifier of the `.docs/backlog.md` item or identified part the change completes, and otherwise a new one: an uppercase type prefix and the four-digit number above the highest used in `.docs/changes.md`, in `.docs/backlog.md` and its history, and in the domain registers.
