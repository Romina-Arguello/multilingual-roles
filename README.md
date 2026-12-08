# multilingual-roles

An [Agent Skill](https://agentskills.io) that lets you configure **three independent language roles** when working with an AI coding assistant:

| Role | Example | Applies to |
|---|---|---|
| Conversation | Spanish | How the assistant talks to you |
| Audience | French | User-facing content (UI text, docs for end users) |
| Code | English | Identifiers, code comments, commit messages |

## The problem

Many developers work across three languages at once:

- the language they **think** in,
- the language their **users and colleagues** read,
- **English**, the convention for code.

AI coding assistants handle this poorly. You keep repeating instructions like
*"Reply in French even though I write in Spanish, but keep code and commits in English"*,
and after a while the assistant drifts back to the language you type in.

## Why I built it

Spanish is my native language; I live and work in France as a web developer.
I think and write much faster in Spanish, but my deliverables must be in French
and my code in English. Translating every idea mentally, and re-explaining the
language rules to the AI again and again, cost me time and focus.

This skill aims to make those three roles explicit and persistent, so I can think
in my own language while the output follows professional conventions.

## Installation (Claude Code)

### 1. Copy the skill

Copy the `skills/multilingual-roles/` folder into the `.claude/skills/`
folder of your project.

### 2. Activate it in `AGENTS.md`

This skill applies to every task, so its description alone does not trigger
it reliably. Add these lines to the `AGENTS.md` file at the root of your
project (create the file if needed):

```markdown
## Languages

Use the `multilingual-roles` skill for every task that produces code, UI
text, documentation or commit messages.
```

If your project also has a `CLAUDE.md`, Claude Code reads only that file.
Add this line to your `CLAUDE.md` so that it imports `AGENTS.md`:

```markdown
@AGENTS.md
```

### 3. Configure the project (optional)

Create a `.multilingual-roles.json` file at the root of your project and
commit it, so that every contributor shares the same languages:

```json
{
  "audience": "fr-FR",
  "code": "en"
}
```

Without this file, the assistant asks for the missing languages once per
session.

## Status

🚧 **Work in progress**: the skill works in manual tests with Claude Code. Evals are pending before the first release.

## Roadmap

- [x] Constitution (guiding principles)
- [x] Specification
- [x] `SKILL.md`
- [ ] Evals (with/without the skill, graded by a sub-agent)
- [ ] Documentation and publication on skills.sh

## License

[MIT](LICENSE) © 2026 Romina Arguello
