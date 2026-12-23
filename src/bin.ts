#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { lireConfig } from "./config.js";
import { texteErreur } from "./erreurs.js";
import { creerServeur } from "./serveur.js";

// stdout porte le protocole MCP : tout message humain passe par stderr.
try {
  const serveur = creerServeur(lireConfig(process.env));
  await serveur.connect(new StdioServerTransport());
} catch (e) {
  process.stderr.write(`pathly-mcp : ${texteErreur(e)}\n`);
  process.exit(1);
}
