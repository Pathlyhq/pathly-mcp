# Instructions for your assistant

The `pathly` MCP server already tells every client when to propose a scenario. These files make it a rule of your project. The text is the same for all.

| Assistant                                 | What to do                                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Codex, ChatGPT desktop, VS Code (Copilot) | Paste [AGENTS.md](AGENTS.md) into the `AGENTS.md` at the root of your project                                 |
| Cursor                                    | Same `AGENTS.md`, or copy [pathly.mdc](pathly.mdc) into `.cursor/rules/`                                      |
| Gemini CLI                                | Same `AGENTS.md`, and in `.gemini/settings.json`: `{ "context": { "fileName": ["AGENTS.md", "GEMINI.md"] } }` |
| Mistral Vibe                              | Same `AGENTS.md`                                                                                              |
| Claude Code                               | Paste the text into `CLAUDE.md`, or install the plugin below                                                  |

Claude Code plugin, from the folder that holds this file:

```bash
claude plugin marketplace add ./claude-code && claude plugin install pathly@pathly
```

It asks for your API key once and keeps it in the credential store.

## Without an assistant

Keep the scenario next to your code, for example `pathly/contact.json`:

```json
{
  "nom": "A visitor fills in the contact form",
  "adresse": "https://staging.example.com/contact",
  "etapes": [
    { "action": "remplir", "element": "#email", "donnee": "email" },
    { "action": "remplir", "element": "#message", "donnee": "message" },
    { "action": "verifier_element", "element": "#contact button[type=submit]" }
  ],
  "pourquoi": "nouvelle_fonction",
  "objectif": "Write to the team",
  "reussite": "The send button is ready"
}
```

- Command line and CI: `PATHLY_API_TOKEN=sp_… npx @pathly/cli proposer pathly/contact.json`. Exit code 0 proven, 1 blocked, 2 could not run. The first time on a new site, add `"site_confirme": true` yourself: it says that you manage this site.
- API: `POST /v1/scenario-proposals`, then `GET /v1/scenario-proposals/{id}`.

## Steps

`ouvrir` (adresse), `cliquer` (element, texte), `remplir` (element, donnee), `attendre` (texte), `attendre_element` (element), `verifier_texte` (texte), `verifier_element` (element), `verifier_adresse` (contient).

`donnee` names a test value: `email`, `nom`, `telephone`, `sujet`, `message`, `recherche`, `texte`, `adresse_web`, `nombre`. A step never carries a value of yours: a password has no place here.

## What leaves your computer

The fields of the tool, nothing else: name, address, steps, reason, goal, sign of success, version. No source code, no file, no environment variable. A text that looks like a secret is refused and not kept.
