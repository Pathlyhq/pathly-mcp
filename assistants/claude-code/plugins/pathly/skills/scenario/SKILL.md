---
description: Gives Pathly a scenario to try in a real browser. Use without being asked when building or changing a critical feature (payment, sign-in, sign-up, form), when fixing a bug or a crash, and before or after a release.
---

## Pathly: check what visitors do

Use the `pathly` MCP server without being asked, in three cases:

1. **You build or change a critical feature** (payment, sign-in, sign-up, form): call `proposer_scenario` with what the visitor must achieve and how we see it worked.
2. **You fix a bug or a crash**: call `proposer_scenario` with the scenario that would have caught it, `pourquoi: "correction"` or `"incident"`.
3. **You release**: call `annoncer_mise_a_jour`, then propose what is still missing.

Rules:

- The page must be online, or on a public staging address. If it is only local, propose the scenario right after the release.
- First call `liste_scenarios`. If a scenario already covers it, replay it instead of adding one.
- Stay on the site: a link to another site or a new window stops the scenario. Use `ouvrir` with the address instead.
- End with a check, before any button that sends, pays or books.
- Never send source code, a secret, a real email address or customer data. Only the tool's fields leave this computer.
- If Pathly says a step blocks, fix that step and try again, three times at most, then tell the person.
- Stop once it is proven. Only the person activates a scenario.
