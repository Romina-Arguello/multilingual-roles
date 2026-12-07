# multilingual-roles Constitution

Non-negotiable principles of this project. Every specification, `SKILL.md`
change and eval MUST comply with them.

The key words "MUST", "MUST NOT", "SHOULD", "SHOULD NOT" and "MAY" in this
document are to be interpreted as described in BCP 14 (RFC 2119, RFC 8174)
when, and only when, they appear in all capitals.

## Core Principles

### I. Role Separation

- The skill MUST distinguish three independent language roles:
  - **Conversation**: messages addressed to the user of the agent
    (explanations, questions, summaries).
  - **Audience**: text read by the end users of the product
    (UI labels, error messages, end-user documentation).
  - **Code**: identifiers, code comments and commit messages.
- Every piece of output MUST belong to exactly one role.
- A role MUST NOT leak into another one
  (e.g. no French identifier, no Spanish UI label).
- Ambiguous cases MUST be listed and resolved in the specification,
  never decided implicitly.

**Rationale:** the audience role is what existing skills lack. Mixing
languages harms code maintainability and end-user trust.

### II. Explicit Configuration

- Each language role MUST come from an explicit configuration,
  never be guessed silently from the context.
- Each role MUST be expressed as a BCP 47 language tag
  (e.g. `es-AR`, `fr-FR`, `en`).
- The code role MUST default to `en` when not configured.
- If the conversation or audience role is missing, the skill MUST ask
  the user once instead of assuming a value.
- The configuration source and format MUST be defined in the
  specification.

**Rationale:** guessed languages produce inconsistent output. An explicit
configuration makes the behavior reproducible and testable by evals.

### III. Meaning Fidelity

- Changing the language of a text MUST NOT change its meaning
  or its technical accuracy.
- Code elements quoted in conversation or audience text (identifiers,
  commands, file paths) MUST stay verbatim, formatted as code.
- Established technical terms MUST stay unchanged when the target
  language uses them as-is (e.g. `commit`, `push`, `API`).
- Existing content MUST NOT be translated unless the user asks for it
  (existing code, user data, proper nouns, brand names).

**Rationale:** a correct language with a wrong meaning is worse than no
translation. Altered commands or identifiers break the user's work.

### IV. Portability

- The skill MUST conform to the Agent Skills specification
  (https://agentskills.io/specification).
- The skill MUST NOT rely on experimental fields (e.g. `allowed-tools`)
  to work correctly.
- Instructions MUST NOT depend on tools or features specific to a
  single agent.
- File references MUST use relative paths from the skill root.
- The skill MUST pass `skills-ref validate` before each release.
- The skill MUST be tested on Claude Code, then on at least one other
  agent (Cursor) before version 1.0.0.

**Rationale:** an open standard lets one skill serve every compatible
agent. Agent-specific features would lock users into one tool.

### V. Evals as a Gate

- Every behavior defined in the specification MUST be covered by at
  least one eval.
- Each eval MUST define an input prompt and verifiable pass/fail criteria.
- Evals MUST compare runs with and without the skill (baseline).
- Criteria SHOULD be graded by script when possible; otherwise by an
  independent grader that did not produce the output.
- A release MUST NOT be published while any eval fails.
- Eval results MUST be versioned in the repository.

**Rationale:** without evals, "the skill works" is an opinion. Evals turn
it into evidence and catch regressions before users do.

### VI. Context Economy

- `SKILL.md` MUST stay under 500 lines; the body SHOULD stay under
  5,000 tokens.
- Detailed material (per-locale conventions, examples) MUST live in
  separate files under `references/`, loaded only when needed.
- File references MUST stay one level deep from `SKILL.md`.
- The `description` MUST state what the skill does and when to use it,
  with keywords that help the agent trigger it.
- Every instruction MUST earn its place: no redundant or decorative text.

**Rationale:** the context window is shared with the user's real work.
A lean skill loads fast, triggers reliably and leaves room for the task.

### VII. Security

- Secrets MUST NEVER be committed: `.env` is ignored, only `.env.example`
  is versioned.
- Commits MUST use the GitHub `noreply` email.
- The skill folder MUST NOT ship executable scripts unless the
  specification justifies them; any script MUST work offline and
  document what it does.
- Instructions MUST NOT ask the agent to read, send or store user data
  beyond the current task.
- Tooling dependencies (e.g. for evals) SHOULD be minimal and locked
  with a lockfile.

**Rationale:** users install skills into their own environment. A skill
must be safe to install without reading its code line by line.

### VIII. Audience Locale Conventions

- Audience text MUST use the established professional terminology of
  the configured locale, not literal translations
  (e.g. `fr-FR`: "cahier des charges", "recette").
- Audience text MUST follow the locale's typography
  (e.g. `fr-FR`: no-break space before `: ; ! ?`, « » quotes).
- Dates, numbers and currencies MUST follow the locale's formats;
  generated code SHOULD use standard APIs (e.g. `Intl.DateTimeFormat`,
  `Intl.NumberFormat`) instead of hard-coded formats.
- Conventions for each supported locale MUST be documented in
  `references/<locale>.md`.
- For a locale without a reference file, the skill MUST apply the
  general conventions of the language and tell the user once.

**Rationale:** correct grammar is not enough. End users judge
professionalism by terminology, typography and formats they expect.

## Governance

- This constitution supersedes every other project document
  (specification, plan, `SKILL.md`, evals). In case of conflict,
  the constitution wins.
- Amendments MUST be made in a dedicated commit
  (`docs(constitution): ...`) that states the change and its rationale.
- Every amendment MUST bump the version (semantic versioning):
  - **MAJOR**: a principle is removed or redefined incompatibly.
  - **MINOR**: a principle is added or materially expanded.
  - **PATCH**: wording, clarifications, typo fixes.
- After each amendment, the specification and evals MUST be reviewed
  for compliance.

**Version**: 1.0.1 | **Ratified**: 2026-12-07 | **Last amended**: 2026-12-07
