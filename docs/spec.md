# Specification: multilingual-roles

| Field        | Value                                    |
|--------------|------------------------------------------|
| Status       | Draft                                    |
| Version      | 0.1.0                                    |
| Date         | 2026-12-07                               |
| Constitution | [v1.0.0](constitution.md)                |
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

_To be written._

## 4. Functional Requirements

_To be written._

## 5. Artifact Classification

_To be written._

## 6. Configuration

_To be written._

## 7. Edge Cases

_To be written._

## 8. Success Criteria

_To be written._

## 9. Assumptions & Dependencies

_To be written._

## 10. Out of Scope

_To be written._

## 11. Open Questions

_To be written._

## 12. Revision History

_To be written._