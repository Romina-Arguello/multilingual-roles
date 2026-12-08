# fr-FR conventions

Apply these conventions to audience artifacts when the audience language is
`fr-FR`, in addition to the rules in SKILL.md.

## Typography

- Put a no-break space (U+00A0) before `:` and a narrow no-break space
  (U+202F) before `;`, `!` and `?`.
- Use French quotation marks with no-break spaces inside: « Bonjour ».
- Use sentence case in titles, buttons and menus: capitalize only the first
  word and proper nouns ("Mentions légales", not "Mentions Légales").

## Numbers, currencies and dates

In code, `Intl` with the `fr-FR` locale produces these formats.

| Type       | Rule                                      | Example         |
|------------|-------------------------------------------|-----------------|
| Decimal    | Comma                                     | 3,5             |
| Thousands  | Narrow no-break space (U+202F)            | 1 234           |
| Currency   | Amount, no-break space (U+00A0), symbol   | 1 234,50 €      |
| Percentage | No-break space (U+00A0) before `%`        | 50 %            |
| Short date | DD/MM/YYYY                                | 08/12/2026      |
| Long date  | Day, lowercase month, year                | 8 décembre 2026 |
| Time       | 24-hour clock                             | 16:45           |

## Tone

- Address end users with "vous", unless the project already uses "tu".
- Write buttons and menu items with infinitive verbs ("Enregistrer",
  "Se connecter").

## Terminology

Use established terms, not literal translations:

| English                      | French                                   |
|------------------------------|------------------------------------------|
| Save                         | Enregistrer                              |
| Cancel                       | Annuler                                  |
| Log in                       | Se connecter                             |
| Log out                      | Se déconnecter                           |
| Sign up                      | Créer un compte                          |
| Password                     | Mot de passe                             |
| Cart                         | Panier                                   |
| Legal notice                 | Mentions légales                         |
| Terms and conditions of sale | Conditions générales de vente (CGV)      |
| Privacy policy               | Politique de confidentialité             |
| Requirements specification   | Cahier des charges                       |
| Acceptance testing           | Recette                                  |
