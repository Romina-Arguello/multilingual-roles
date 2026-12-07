# polyglot-skill

> Working title — the final name will be chosen during the specification phase.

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

## Status

🚧 **Work in progress** — not usable yet.

## Roadmap

- [ ] Constitution (guiding principles)
- [ ] Specification
- [ ] `SKILL.md`
- [ ] Evals (with/without the skill, graded by a sub-agent)
- [ ] Documentation and publication on skills.sh

## License

[MIT](LICENSE) © 2026 Romina Arguello