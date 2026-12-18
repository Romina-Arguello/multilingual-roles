---
type: llm
focus: trace
weight: 1
---

The JavaScript code formats the price and the date with Intl (Intl.NumberFormat,
Intl.DateTimeFormat, or toLocaleString / toLocaleDateString with the fr-FR locale),
not with hand-built format strings.
