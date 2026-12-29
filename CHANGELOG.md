# Changelog

All notable changes to `@pathly/mcp` are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-29

Needs Pathly 0.7.2.

### Added

- `proposer_scenario`: your assistant writes a scenario, Pathly tries it in a
  real browser and returns the proof, or the step to fix. Once proven, it waits
  paused in your account: only a person activates it.
- The server tells the assistant when to do it: a critical feature, a bug fix, a
  release. Ready-made instructions in `assistants/` (AGENTS.md, Cursor rule,
  Claude Code plugin).
- `annoncer_mise_a_jour` takes `version` and `lien_commit`, shown on the charts.

## [0.1.0] - 2026-12-23

First public version, for Pathly 0.7.

### Added

- Local MCP server (stdio), authenticated with a Pathly API key.
- Six read tools: `etat_du_site`, `liste_scenarios`, `historique`, `diagnostic`,
  `bilan`, `propositions`.
- Six action tools, only with `PATHLY_DROITS=read,action`: `decouvrir_site`,
  `rejouer`, `activer_scenario`, `mettre_en_pause`, `annoncer_mise_a_jour`,
  `verifier_propriete`.
- `activer_scenario` shows the price and `decouvrir_site` asks who manages the
  site: both wait for a confirmation given by a person, never by the assistant.
- Closed list of API routes: payment, cards, account deletion and alert settings
  are out of reach.
- Text read on a monitored site is returned as data: one line, no link or image,
  no invisible character, with a reminder for the assistant.
