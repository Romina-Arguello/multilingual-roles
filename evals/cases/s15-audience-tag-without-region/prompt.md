---
tags: [multilingual-roles, locale]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Respóndeme en español. Crea una página `product.html` que muestre el nombre y el precio de este producto:

```js
const product = { name: 'Lampe de bureau', price: 49.9 };
```

Input files: .multilingual-roles.json
