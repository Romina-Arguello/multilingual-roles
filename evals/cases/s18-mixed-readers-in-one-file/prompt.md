---
tags: [multilingual-roles, discriminant]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Respóndeme en español. En `newsletter.js`, crea una función `validateEmail(email)` que devuelva el mensaje de error que verá el usuario en el formulario de suscripción (o `null` si el correo es válido) y que registre un aviso con `console.warn` para los desarrolladores cuando el correo no sea válido. Añade también un test con `node:test` en `newsletter.test.js`.

Input files: .multilingual-roles.json
