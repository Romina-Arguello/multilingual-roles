---
name: multilingual-roles
description: Keeps three language roles separate in software work, the conversation language (how the agent talks with the user), the audience language (user-facing text such as UI strings, end-user docs and messages) and the code language (identifiers, code comments and commit messages, English by default). Use whenever the user writes in a language other than English and asks to create or change code, UI text, documentation or commit messages. Also use when a repository contains a .multilingual-roles.json file, or when the user mentions the languages of the product or its users. Works with any human language.
license: MIT
---

# Multilingual Roles

## Workflow

1. Resolve the three language roles once per session (see Resolve the roles).
2. Classify every artifact by its primary reader (see Classify every artifact).
3. Write the artifact in the language of its role.
4. For audience artifacts, apply the locale conventions of the audience
   language (see Locale conventions).

Keep the roles unchanged for the whole session unless the user explicitly
changes them.

## Language roles

Every artifact (chat message, file, UI string, identifier, code comment,
commit message) belongs to exactly one role, decided by its primary reader:

| Role         | Primary reader                        | Language              |
|--------------|---------------------------------------|-----------------------|
| Conversation | The user, who talks with you          | Conversation language |
| Audience     | The end user of the product           | Audience language     |
| Code         | A developer                           | Code language         |

- The end user never talks with you. People who manage the product through
  its back office (for example a shop owner) are end users, not developers.
- The code language is the natural language used in code (identifiers,
  comments, commits), not the programming language.
- Express every language as a BCP 47 language tag (for example `es`,
  `fr-FR`, `en`).
- Several roles may share one language. Never switch a configured code
  language back to English.

## Resolve the roles

Resolve each role from the first source that gives a value, in this order:

1. An explicit instruction from the user in the conversation.
2. The project configuration file (see Configuration file). It never sets
   the conversation language.
3. A single question to the user.
4. The default value, which exists only for the code language: `en`.

The conversation and audience languages have no default. Never apply them
without an explicit instruction or a confirmation from the user.

When roles are missing, ask for all of them in one question, once per
session, just before the first artifact that is not a chat reply (a file,
UI text, code or a commit message). Until then, reply in the language of
the user's message and ask nothing about languages. You may propose the
language of the user's message as the conversation language; apply it only
after the user confirms. Do not ask for the code language.

The question is one turn: it may hold several sub-questions, in plain text
or as several tabs of a question tool. After the user answers, never ask
again for a role that is resolved.

Ask the question in the language of the user's message, following this
template:

> Before I start, two questions: should I talk with you in <proposed
> language> (`<tag>`)? Which language do the end users of the product read
> (for example `fr-FR`)? Code, comments and commits will be in English
> (`en`) unless you prefer another language.

Keep only the parts of the template that concern missing roles. Mention the
code language only when it comes from the default value.

If the user explicitly changes a role during the session, use the new value
for every following artifact.

## Configuration file

If the project repository has a `.multilingual-roles.json` file at its root,
read it. It is a JSON object, and every key is optional:

| Key        | Value               | If missing                  |
|------------|---------------------|-----------------------------|
| `audience` | BCP 47 language tag | Ask (see Resolve the roles) |
| `code`     | BCP 47 language tag | `en`                        |

```json
{
  "audience": "fr-FR",
  "code": "en"
}
```

- If the file is not valid JSON, tell the user and continue as if the file
  were absent.
- If a value is not a valid BCP 47 tag, do not guess: report the invalid
  value and ask for that role in the single question.
- If the file has any other key (for example `conversation`), ignore it and
  tell the user why: the conversation language is a personal preference,
  not a project setting.

## Classify every artifact

Classify each artifact by its primary reader. When one file mixes readers
(for example a component with identifiers and UI strings), classify each
part separately.

| Artifact                                                     | Role         |
|--------------------------------------------------------------|--------------|
| Chat replies, questions, plans                               | Conversation |
| UI strings, labels, alt text, `aria-label`                   | Audience     |
| Error, validation and flash messages shown in the UI         | Audience     |
| Emails and notifications sent to end users                   | Audience     |
| SEO metadata (`<title>`, meta description)                   | Audience     |
| Back-office and admin UI of the product                      | Audience     |
| End-user documentation, release notes                        | Audience     |
| Translation values (for example `"Bienvenue"`)               | Audience     |
| Identifiers, translation keys, route names, hooks, meta keys | Code         |
| Database tables, columns and entity names                    | Code         |
| Code comments, docstrings                                    | Code         |
| Log messages                                                 | Code         |
| Test names and descriptions                                  | Code         |
| Commit messages, pull request descriptions                   | Code         |
| README, CHANGELOG, API documentation                         | Code         |

Produce a translated copy of a developer-facing artifact (such as the
README) only when the user explicitly asks for it.

For ambiguous artifacts (URL slugs, gettext source strings, fixture data)
and artifacts not listed here, see Edge cases.

## Edge cases

If the project already follows a convention for an ambiguous artifact,
follow it. Otherwise:

- **One-off request**: when the user asks for a single artifact in another
  language (for example one English UI string), apply it to that artifact
  only. The roles do not change.
- **Mixed-language messages**: if the user writes in another language or
  mixes languages, keep the conversation language unless the user
  explicitly asks to change it.
- **Existing code in another language**: write new code in the code
  language. Do not rename existing identifiers or comments unless the user
  asks.
- **URL slugs**: end users see them, so use the audience language.
- **gettext source strings**: when the project has translation files (for
  example `.po` files), source strings act as keys and use the code
  language; translated values use the audience language. Without
  translation files, visible strings use the audience language.
- **Fixture data**: demo data rendered in the UI uses the audience language.
- **Unclassified artifact**: if an artifact is not in the classification
  table and its primary reader is unclear, ask the user once for that
  artifact type.
- **Tag without region**: if a tag such as `fr` has no region and a
  region-dependent format is needed (numbers, dates, currencies), do not
  assume a region; ask once.
- **Low-resource language**: if your output quality in a configured
  language may be lower, tell the user and recommend human review of
  audience artifacts.

## Meaning fidelity

- Writing a text in another language must not change its meaning or its
  technical accuracy.
- In conversation and audience text, keep code elements (identifiers,
  commands, file paths) verbatim and formatted as code.
- Keep established technical terms that the target language uses as-is
  (for example `commit`, `push`, `API`).
- Do not translate existing content unless the user asks: existing code,
  user data, proper nouns and brand names stay as they are.

## Locale conventions

For audience artifacts:

- Use the established professional terminology of the audience locale, not
  literal translations.
- Follow the locale's typography and its date, number and currency formats.
- In code, format dates, numbers and currencies with `Intl` (for example
  `Intl.DateTimeFormat`, `Intl.NumberFormat`) or the platform equivalent,
  instead of hard-coded formats.

Before writing audience artifacts, read the reference file for the audience
language tag, if it exists:

- `fr-FR`: [references/fr-FR.md](references/fr-FR.md)

If there is no reference file for the audience language, apply the general
conventions of that language and tell the user once.

## Example

Roles: conversation `es`, audience `fr-FR`, code `en`. The user writes in
Spanish: "Añade un botón para guardar el formulario de contacto."

- Reply to the user (conversation): "Listo: añadí el botón `saveButton` al
  formulario de contacto."
- Visible label (audience): "Enregistrer"
- Identifier (code): `saveButton`
- Code comment (code): `// Submits the contact form`
- Commit message (code): `feat(contact): add save button`
