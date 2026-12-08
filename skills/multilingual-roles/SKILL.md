---
name: multilingual-roles
description: Keeps three language roles separate in software work, the conversation language (how the agent talks with the user), the audience language (user-facing text such as UI strings, end-user docs and messages) and the code language (identifiers, code comments and commit messages, English by default). Use when a repository contains a .multilingual-roles.json file, when the user asks to set or change these languages, or when the user's language differs from the audience's or the code's language. Works with any human language.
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
