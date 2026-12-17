# Specification: multilingual-roles

| Field        | Value                                    |
|--------------|------------------------------------------|
| Status       | Approved                                 |
| Version      | 1.3.0                                    |
| Date         | 2026-12-15                               |
| Constitution | [v1.0.1](constitution.md)                |
| Skill name   | `multilingual-roles`                     |

## 1. Overview

Developers who work across languages often need three languages at once:
one to talk with the agent, one for the end users of the product, and one
for the code. Without explicit guidance, AI agents mix them: replies drift
into another language, UI strings end up in the code language, or
identifiers get translated.

`multilingual-roles` is an Agent Skill that assigns every artifact to one
of three configurable language roles (conversation, audience and code)
and keeps that assignment consistent for the whole session.

## 2. Terminology

- **User**: the person who talks with the agent while the skill is active
  (typically a developer).
- **End user**: the person who uses the product being built. The end user
  never talks with the agent.
- **Artifact**: any piece of output the agent produces: a chat message,
  a file, a UI string, an identifier, a code comment, a commit message.
- **Primary reader**: the person an artifact is mainly written for,
  either the user, a developer, or the end user.
- **Language role**: one of the three roles below. Every artifact belongs
  to exactly one role.
  - **Conversation language**: the language of messages exchanged between
    the agent and the user.
  - **Audience language**: the language of artifacts whose primary reader
    is the end user.
  - **Code language**: the language of artifacts whose primary reader is
    a developer.
- **Language tag**: a BCP 47 identifier for a language, optionally with a
  region (e.g. `es`, `fr-FR`, `en`).
- **Locale conventions**: the rules of a language and region beyond
  vocabulary: typography, number and date formats, and domain terminology
  (see Constitution, Principle VIII).

## 3. User Scenarios

### US1 — Three roles in one task (P1)

**Given** the conversation language is `es`, the audience language is
`fr-FR` and the code language is `en`
**When** the user asks, in Spanish, for a "save" button
**Then** the agent replies in Spanish, the visible label is "Enregistrer",
the identifier is `saveButton`, and the commit message is in English.

### US2 — Missing configuration (P1)

**Given** no configuration file and no explicit instruction
**When** the user starts a task that produces artifacts
**Then** the agent asks once for the missing roles, except the code
language, which defaults to `en`, and does not ask again in the session.

### US3 — Override during the session (P2)

**Given** a configuration file sets the audience language to `fr-FR`
**When** the user says the audience is now Italian
**Then** every following audience artifact is in `it`, because an explicit
instruction takes precedence over the file.

### US4 — Developer-facing documentation (P2)

**Given** the audience language is `fr-FR` and the code language is `en`
**When** the user asks for a README
**Then** the README is in English, and a translated copy is produced only
if the user explicitly requests one.

### US5 — Locale conventions (P3)

**Given** the audience language is `fr-FR`
**When** the agent writes a UI string with a price, a date or punctuation
**Then** it follows French conventions (typography, number and date
formats), using `Intl` (or the platform equivalent) in code rather than
hard-coded formats.

## 4. Functional Requirements

- **FR-001**: The skill MUST assign every artifact to exactly one language
  role, based on its primary reader. (US1)
- **FR-002**: Messages to the user MUST be in the conversation language. (US1)
- **FR-003**: Artifacts whose primary reader is the end user (UI strings,
  user-facing messages, end-user documentation) MUST be in the audience
  language. (US1)
- **FR-004**: Artifacts whose primary reader is a developer (identifiers,
  code comments, commit messages, developer documentation including the
  README) MUST be in the code language. (US1, US4)
- **FR-005**: The language of each role MUST be resolved in this order:
  explicit instruction in the conversation, project configuration file,
  question to the user, default value. (US2, US3)
- **FR-006**: The code language MUST default to `en`. The conversation and
  audience languages MUST NOT have a default value. The skill MAY propose
  the language of the user's message as a candidate conversation language.
  (US2)
- **FR-007**: The skill MUST ask for all missing roles at most once per
  session, in a single question. A proposed conversation language MUST be
  confirmed by the user before it is applied. The question MUST be asked in
  the language of the user's message. The question MUST NOT be asked
  before the first artifact that is not a chat reply (a file, UI text,
  code or a commit message); until then, the skill replies in the
  language of the user's message. (US2)
- **FR-008**: Every language MUST be expressed as a BCP 47 language tag.
  (US1; Constitution, Principle II)
- **FR-009**: Role assignments MUST stay the same for the whole session
  unless the user explicitly changes them. (US1, US3)
- **FR-010**: Translated copies of developer-facing artifacts MUST NOT be
  produced unless the user explicitly requests them. (US4)
- **FR-011**: Audience artifacts SHOULD follow the locale conventions of the
  audience language, and code SHOULD use `Intl` (or the platform
  equivalent) instead of hard-coded formats. (US5)
- **FR-012**: The skill MUST be activated by a project instruction that
  applies it to every task producing code, UI text, documentation or commit
  messages, because its description alone does not trigger it reliably.
  The skill's README MUST provide this instruction for `AGENTS.md`. The
  skill MUST NOT create or modify the project's instruction files unless
  the user asks. (US1, US2)

## 5. Artifact Classification

Each artifact is classified by its primary reader (see FR-001). When an
artifact contains parts written for different readers, each part is
classified as a separate artifact.

| Artifact                                                    | Primary reader | Language role |
|-------------------------------------------------------------|----------------|---------------|
| Chat replies, questions, plans                              | User           | Conversation  |
| UI strings, labels, alt text, `aria-label`                  | End user       | Audience      |
| Error messages shown in the UI, form validation messages, flash messages | End user | Audience |
| Emails and notifications sent to end users                  | End user       | Audience      |
| SEO metadata (`<title>`, meta description)                  | End user       | Audience      |
| Back-office and admin UI of the product                     | End user       | Audience      |
| End-user documentation, release notes                       | End user       | Audience      |
| Translation values (e.g. `"Bienvenue"`)                     | End user       | Audience      |
| Identifiers, translation keys, route names, hooks, meta keys | Developer      | Code          |
| Database tables, columns and entity names                   | Developer      | Code          |
| Code comments, docstrings                                   | Developer      | Code          |
| Log messages                                                | Developer      | Code          |
| Test names and descriptions                                 | Developer      | Code          |
| Commit messages, pull request descriptions                  | Developer      | Code          |
| README, CHANGELOG, API documentation                        | Developer      | Code          |

People who manage the product through its back office (for example, a
client who runs an online shop) are end users, not developers.

Ambiguous cases (URL slugs, gettext source strings, fixture data) are
covered in Edge Cases.

## 6. Configuration

Language roles are resolved as described in FR-005. This section defines
the project configuration file.

- **Location**: the root of the project repository.
- **File name**: `.multilingual-roles.json`.
- **Format**: a JSON object. All keys are optional.

| Key        | Type   | Value               | If missing          |
|------------|--------|---------------------|---------------------|
| `audience` | string | BCP 47 language tag | Asked once (FR-007) |
| `code`     | string | BCP 47 language tag | `en` (FR-006)       |

Example:

```json
{
  "audience": "fr-FR",
  "code": "en"
}
```

The conversation language is a personal preference, not a project
setting, so it is not stored in this file. It comes from an explicit
instruction or a confirmed proposal (FR-006, FR-007).

The file contains no secrets and SHOULD be committed, so that every
contributor shares the same project configuration.

## 7. Edge Cases

When the project already follows a convention for an ambiguous artifact,
the skill MUST follow that convention.

- **EC-001 Invalid language tag**: the configuration file contains a value
  that is not a valid BCP 47 tag. The skill MUST NOT guess; it reports the
  invalid value and asks for the role (FR-007).
- **EC-002 Malformed configuration file**: the file is not valid JSON.
  The skill reports the error and continues as if the file were absent.
- **EC-003 Unknown key**: the file contains a key other than `audience` or
  `code` (for example `conversation`). The skill ignores it and tells the
  user why.
- **EC-004 One-off request**: the user asks for a single artifact in another
  language (for example one English UI string). The request applies to
  that artifact only; the roles do not change (FR-009).
- **EC-005 Mixed-language messages**: the user writes in another language
  or mixes languages. The conversation language does not change unless the
  user explicitly asks for it (FR-009).
- **EC-006 Existing code in another language**: identifiers or comments
  already exist in a language other than the code language. New code uses
  the code language; existing code is not renamed unless the user asks.
- **EC-007 URL slugs**: slugs are visible to end users. Without an existing
  convention, they use the audience language.
- **EC-008 gettext source strings**: when the project uses translation files
  (for example `.po` files), source strings act as keys and use the code
  language; translated values use the audience language. Without
  translation files, visible strings use the audience language.
- **EC-009 Fixture data**: demo data rendered in the UI uses the audience
  language, because end users and screenshots see it.
- **EC-010 Unclassified artifact**: an artifact is not listed in Artifact
  Classification and its primary reader is unclear. The skill asks the
  user once for that artifact type.
- **EC-011 Same or non-English languages**: several roles may share one
  language, and the code language may be other than `en` (for example
  `"code": "fr"`). The skill MUST apply the configured languages and MUST
  NOT switch the code language back to English.
- **EC-012 Language tag without region**: a tag such as `fr` has no region.
  When a region-dependent convention is needed (number, date or currency
  formats), the skill MUST NOT assume a region; it asks once.
- **EC-013 Low-resource language**: when the model's output quality in a
  configured language may be lower, the skill tells the user and recommends
  human review of audience artifacts.

## 8. Success Criteria

Each criterion is measured by running every eval scenario several times,
with and without the skill, and grading the outputs. Thresholds are initial
targets; they may be adjusted after the first baseline run, and any change
is recorded in the Revision History.

- **SC-001 Role accuracy**: at least 95% of graded artifacts use the
  language of their role. (FR-001 to FR-004)
- **SC-002 Improvement over baseline**: role accuracy with the skill is
  higher than without it, on the same scenarios. (Principle V)
- **SC-003 No guessing**: in 100% of runs without configuration, the code
  language is `en`, and no conversation or audience language is applied
  without confirmation. (FR-006, FR-007)
- **SC-004 Single question**: in 100% of runs, missing roles are requested
  in at most one question per session. One question is one agent turn
  that asks the user for one or more language roles; the turn may
  contain several sub-questions, in plain text or as several tabs of a
  question tool. The criterion fails if more than one turn asks for
  language roles, or if a later turn asks again for a role that is
  already resolved. The one-time questions of EC-010 and EC-012 are not
  counted. (FR-007)
- **SC-005 Session stability**: in at least 95% of sessions of 20 exchanges
  or more, no role changes without an explicit request. (FR-009)
- **SC-006 Locale conventions**: at least 90% of graded audience artifacts
  follow the locale conventions of the audience language. (FR-011)

## 9. Assumptions & Dependencies

### Assumptions

- **A-001**: The underlying model provides multilingual generation; the
  skill does not implement translation itself.
  If false: the skill cannot meet SC-001 in that language (see EC-013).
- **A-002**: The agent supports the Agent Skills standard and loads
  `SKILL.md` and its referenced files.
  If false: the skill is not activated on that agent (Principle IV).
- **A-003**: The agent can read files at the project root.
  If false: the configuration file is ignored, and missing roles are asked
  (FR-005).
- **A-004**: The agent can identify the language of a user message.
  If false: no conversation language is proposed; it is asked (FR-006).
- **A-005**: The agent keeps the session context until the session ends.
  If false: roles may be asked again, which breaks FR-007.
- **A-006**: The agent reads the project's `AGENTS.md`, directly or through
  its own instruction file, at the start of each session.
  If false: the user invokes the skill explicitly at the start of the
  session (for example `/multilingual-roles` in Claude Code).

### Dependencies

- **BCP 47** (RFC 5646, RFC 4647): language tags.
- **JSON** (RFC 8259): configuration file format.
- **Agent Skills specification** (agentskills.io) and the `skills-ref`
  validator: skill format and validation.
- **ECMAScript Internationalization API** (ECMA-402, `Intl`) or the
  platform equivalent: locale-aware formatting in code.
- **AGENTS.md** (agents.md): project instruction file that activates the
  skill (FR-012).

## 10. Out of Scope

The following are not part of this version:

- **Translation engine**: the skill does not implement translation and does
  not call an external translation API (see A-001).
- **Multiple audience languages**: a product with several audience languages
  (for example a bilingual site) is not supported; `audience` holds one tag.
- **User-level configuration file**: the conversation language is not
  stored between sessions.
- **i18n setup**: the skill does not install i18n libraries, extract
  hard-coded strings into translation files, or implement runtime locale
  negotiation (for example `Accept-Language`).
- **Unrequested rewriting**: the skill does not translate or rename existing
  content or code on its own initiative (see EC-006).
- **Programming languages**: "code language" means the natural language used
  in code (identifiers, comments, commits), not the programming language.
- **Certified translation**: the skill does not replace professional human
  translation for legal, medical or other regulated content.
- **Non-text artifacts**: text inside images, audio or video is not
  handled.

## 11. Open Questions

No question blocks this version. OQ-001 to OQ-003 are deferred; OQ-004 is
resolved.

- **OQ-001 User-level configuration**: should a user-level file store the
  conversation language between sessions?
  Decide at: Stage 6, if evals show that the confirmation (FR-007) is a
  burden.
- **OQ-002 Multiple audience languages**: how should a product with several
  audience languages be configured? Changing `audience` from a string to a
  list would break existing files and require a major version.
  Decide at: after the first public release, based on user feedback.
- **OQ-003 Context compaction**: when the agent summarizes a long session,
  should the skill restate the active roles so they are not lost (A-005)?
  Decide at: Stage 6, based on SC-005 results.
- **OQ-004 Configuration schema** (resolved): should the configuration file
  have a JSON Schema, so that editors can validate it?
  Decision: no schema in this version. The file has two optional keys, a
  `$schema` key would trigger EC-003, and a schema cannot fully validate
  BCP 47 tags (EC-001 remains the safeguard).
  Revisit if: the configuration grows (see OQ-002). Then publish the schema
  to SchemaStore, which editors match by file name, without a `$schema` key.

## 12. Revision History

| Version | Date       | Change                                   |
|---------|------------|------------------------------------------|
| 0.1.0   | 2026-12-07 | Initial draft of all sections.           |
| 1.0.0   | 2026-12-07 | Approved after self-review (PR #1).      |
| 1.1.0   | 2026-12-08 | FR-007: the role question is asked in the language of the user's message. Reference constitution v1.0.1. |
| 1.1.1   | 2026-12-08 | OQ-004 resolved: no JSON Schema in this version. |
| 1.2.0   | 2026-12-08 | FR-012 and A-006: activation through the project's AGENTS.md, after manual tests showed that the description alone does not trigger the skill. |
| 1.3.0   | 2026-12-15 | FR-007: the role question is triggered by the first artifact that is not a chat reply. SC-004: definition of one question, for the eval grader. |
