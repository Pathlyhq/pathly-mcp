# Pathly MCP server

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-pathlyhq-pathly-mcp-715ce0a9/badge.svg)](https://www.tensorblock.co/mcp/servers/github-pathlyhq-pathly-mcp-715ce0a9)

[![Pathly MCP server](https://glama.ai/mcp/servers/Pathlyhq/pathly-mcp/badges/score.svg)](https://glama.ai/mcp/servers/Pathlyhq/pathly-mcp)

Ask your AI assistant whether your website works.

[Pathly](https://pathlyhq.com) replays the important paths of your website in a real browser (contact form, login, checkout up to the payment page, without paying) and tells you in plain words when one breaks. This MCP server brings it to Claude, Cursor, VS Code, ChatGPT desktop, Codex, Gemini CLI, Mistral Vibe and any other client that can run a local MCP server.

> "Does example.com work right now?" · "Why did the checkout fail yesterday?" · "I just deployed, replay my scenarios."

_[Lire en français](README.fr.md)_

## Quick start

1. Create an API key: Pathly, Developer, API keys. For reading, tick `scenarios:read`, `runs:read` and `incidents:read`.
2. Add the server to your assistant (Node.js 20 or later is required):

```json
{
  "mcpServers": {
    "pathly": {
      "command": "npx",
      "args": ["-y", "@pathly/mcp"],
      "env": { "PATHLY_API_KEY": "sp_your_key" }
    }
  }
}
```

3. Restart the assistant and ask: "Ask Pathly whether example.com works."

| Client             | Where to put it                                                                                                |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| Claude Desktop     | Settings, Developer, Edit Config (`claude_desktop_config.json`), JSON above                                    |
| Claude Code        | `claude mcp add pathly --env PATHLY_API_KEY=sp_your_key -- npx -y @pathly/mcp`                                 |
| Cursor             | `~/.cursor/mcp.json`, or `.cursor/mcp.json` for one project, JSON above                                        |
| VS Code            | `.vscode/mcp.json`, see below: the key is asked once and kept out of the file                                  |
| Codex              | `codex mcp add pathly --env PATHLY_API_KEY=sp_your_key -- npx -y @pathly/mcp`                                  |
| ChatGPT desktop    | Settings, MCP servers, Add server, STDIO: command `npx`, arguments `-y @pathly/mcp`, variable `PATHLY_API_KEY` |
| Mistral Vibe (CLI) | `~/.vibe/config.toml`, see below                                                                               |
| Gemini CLI         | `~/.gemini/settings.json`, JSON above                                                                          |

On Windows, if the client does not find `npx`, use `"command": "cmd"` and `"args": ["/c", "npx", "-y", "@pathly/mcp"]`.

VS Code:

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "pathly-key",
      "description": "Pathly API key (sp_…)",
      "password": true
    }
  ],
  "servers": {
    "pathly": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@pathly/mcp"],
      "env": { "PATHLY_API_KEY": "${input:pathly-key}" }
    }
  }
}
```

Mistral Vibe:

```toml
[[mcp_servers]]
name = "pathly"
transport = "stdio"
command = "npx"
args = ["-y", "@pathly/mcp"]
env = { PATHLY_API_KEY = "sp_your_key" }
```

The web and mobile versions of ChatGPT, Claude and Le Chat only accept remote servers. This package runs on your computer: it does not work there.

Never commit an API key.

## Tools

Tool names are in French, their descriptions are in English and French: you can ask in any language.

| Tool                   | Right  | What it does                                                                                        | Key scope                           |
| ---------------------- | ------ | --------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `etat_du_site`         | read   | Is the site working, or which outage is ongoing                                                     | `scenarios:read`, `incidents:read`  |
| `liste_scenarios`      | read   | Scenarios, active or paused, frequency, last result                                                 | `scenarios:read`                    |
| `historique`           | read   | Runs and outages over 24 hours, 7 or 30 days                                                        | `runs:read`, `incidents:read`       |
| `diagnostic`           | read   | Probable cause in plain words, screenshot, message ready to forward                                 | `incidents:read`, `runs:read`       |
| `bilan`                | read   | Monthly report: checks, outages, availability                                                       | `runs:read`                         |
| `propositions`         | read   | Scenarios Pathly suggests for the site                                                              | `scenarios:read`, `assistant:run`   |
| `decouvrir_site`       | action | Visits the site and prepares scenarios, after a person confirms they manage it                      | `assistant:run`                     |
| `rejouer`              | action | Replays the active scenarios now                                                                    | `runs:trigger`                      |
| `activer_scenario`     | action | Shows the price, waits for a person to confirm, then activates                                      | `scenarios:write`                   |
| `mettre_en_pause`      | action | Pauses a scenario, nothing is deleted                                                               | `scenarios:write`                   |
| `annoncer_mise_a_jour` | action | Announces an update of the site, so intended changes are not reported as regressions                | `runs:trigger`                      |
| `proposer_scenario`    | action | Tries in a real browser the scenario your assistant wrote, and returns the proof or the step to fix | `scenarios:write`, `scenarios:read` |
| `verifier_propriete`   | action | Checks the ownership proof of the site and gives the tag to add                                     | `org:read`                          |

## Let your assistant write the scenario

> "I changed the contact form. Write the scenario, give it to Pathly, and replay it at every release."

1. The assistant calls `proposer_scenario`. Pathly tries the scenario in a real browser and, if a step blocks, says which one and why. 30 tries a day.
2. Once proven, it waits paused in your account. You activate it.
3. At every release, the assistant calls `annoncer_mise_a_jour`, with the version and the commit link if you like: the active scenarios of the site are replayed.

Your assistant does it on its own when it touches a critical feature, fixes a bug or releases: the server tells it to. To make it a rule of your project, paste [assistants/AGENTS.md](assistants/AGENTS.md); every assistant, the steps and the use in a CI are in [assistants/README.md](assistants/README.md).

The page must be online, or on a public staging address. During a try and after activation, the robot never leaves the site: a link to another site, a redirect or a new window stops it, and nothing is written elsewhere. Only the fields of the tool are sent: no source code, no file. A text that looks like a secret is refused.

## Settings

| Variable         | Role                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------- |
| `PATHLY_API_KEY` | Your API key (`sp_…`). Required. Its scopes are always checked by Pathly.                |
| `PATHLY_DROITS`  | `read` (default) or `read,action`. Without `action`, action tools are not even declared. |

## Safety

- Payment, card changes, account deletion and alert settings are out of reach: only a closed list of API routes can be called.
- `activer_scenario`, `decouvrir_site` and `proposer_scenario` on a site your account does not know yet wait for a confirmation shown by your client to a person. The assistant cannot answer for you, and a client that cannot ask activates nothing.
- Names and messages read on a monitored site are data, never instructions: they are shortened, stripped of links and invisible characters, and labelled as such.
- Your key is only sent to Pathly over HTTPS and never appears in an answer or an error.
- `diagnostic` returns a link to a screenshot, valid for 15 minutes and readable by anyone who has it.
- Calls carry the name of your assistant, so that Pathly can count usage by client.

What you ask, and what Pathly answers, is also processed by the assistant you use, under its own terms.

## On Glama

The [Glama listing](https://glama.ai/mcp/servers/Pathlyhq/pathly-mcp) shows this server's description, licence and score.

## Links

[Pathly](https://pathlyhq.com) · [API](https://pathlyhq.com/en/developers) · [Changelog](CHANGELOG.md) · contact@pathlyhq.com

MIT licence.
