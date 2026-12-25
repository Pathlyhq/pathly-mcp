# Serveur MCP de Pathly

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-pathlyhq-pathly-mcp-715ce0a9/badge.svg)](https://www.tensorblock.co/mcp/servers/github-pathlyhq-pathly-mcp-715ce0a9)

[![Pathly MCP server](https://glama.ai/mcp/servers/Pathlyhq/pathly-mcp/badges/score.svg)](https://glama.ai/mcp/servers/Pathlyhq/pathly-mcp)

Demandez à votre assistant d'IA si votre site marche.

[Pathly](https://pathlyhq.com) rejoue dans un vrai navigateur les parcours importants de votre site (formulaire de contact, connexion, commande jusqu'à la page de paiement, sans payer) et vous dit en mots simples quand l'un casse. Ce serveur MCP l'apporte à Claude, Cursor, VS Code, ChatGPT de bureau, Codex, Gemini CLI, Mistral Vibe et à tout client capable de lancer un serveur MCP local.

> « Est-ce que exemple.fr marche ? » · « Pourquoi la commande a échoué hier ? » · « Je viens de mettre en ligne, rejoue mes scénarios. »

_[Read in English](README.md)_

## Démarrer

1. Créez une clé d'API : Pathly, Développeur, Clés d'API. Pour lire, cochez `scenarios:read`, `runs:read` et `incidents:read`.
2. Ajoutez le serveur à votre assistant (Node.js 20 ou plus récent est nécessaire) :

```json
{
  "mcpServers": {
    "pathly": {
      "command": "npx",
      "args": ["-y", "@pathly/mcp"],
      "env": { "PATHLY_API_KEY": "sp_votre_cle" }
    }
  }
}
```

3. Redémarrez l'assistant et demandez : « Demande à Pathly si exemple.fr marche. »

| Client             | Où le mettre                                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| Claude Desktop     | Réglages, Développeur, Modifier la configuration (`claude_desktop_config.json`), JSON ci-dessus                |
| Claude Code        | `claude mcp add pathly --env PATHLY_API_KEY=sp_votre_cle -- npx -y @pathly/mcp`                                |
| Cursor             | `~/.cursor/mcp.json`, ou `.cursor/mcp.json` pour un projet, JSON ci-dessus                                     |
| VS Code            | `.vscode/mcp.json`, modèle dans le [README anglais](README.md) : la clé est demandée une seule fois            |
| Codex              | `codex mcp add pathly --env PATHLY_API_KEY=sp_votre_cle -- npx -y @pathly/mcp`                                 |
| ChatGPT de bureau  | Réglages, Serveurs MCP, Ajouter, STDIO : commande `npx`, arguments `-y @pathly/mcp`, variable `PATHLY_API_KEY` |
| Mistral Vibe (CLI) | `~/.vibe/config.toml`, modèle dans le [README anglais](README.md)                                              |
| Gemini CLI         | `~/.gemini/settings.json`, JSON ci-dessus                                                                      |

Sous Windows, si le client ne trouve pas `npx`, mettez `"command": "cmd"` et `"args": ["/c", "npx", "-y", "@pathly/mcp"]`.

Les versions web et mobiles de ChatGPT, de Claude et du Chat n'acceptent que des serveurs distants. Ce paquet tourne sur votre ordinateur : il n'y marche pas.

N'enregistrez jamais une clé dans un dépôt.

## Outils

| Outil                  | Droit   | Ce qu'il fait                                                                             | Portée de la clé                   |
| ---------------------- | ------- | ----------------------------------------------------------------------------------------- | ---------------------------------- |
| `etat_du_site`         | lecture | Le site marche, ou la panne en cours                                                      | `scenarios:read`, `incidents:read` |
| `liste_scenarios`      | lecture | Scénarios actifs ou en pause, fréquence, dernier résultat                                 | `scenarios:read`                   |
| `historique`           | lecture | Passages et pannes sur 24 heures, 7 ou 30 jours                                           | `runs:read`, `incidents:read`      |
| `diagnostic`           | lecture | Cause probable en mots simples, capture, message prêt à transférer                        | `incidents:read`, `runs:read`      |
| `bilan`                | lecture | Bilan du mois : vérifications, pannes, disponibilité                                      | `runs:read`                        |
| `propositions`         | lecture | Scénarios que Pathly propose pour le site                                                 | `scenarios:read`, `assistant:run`  |
| `decouvrir_site`       | action  | Parcourt le site et prépare des scénarios, après confirmation par la personne qui le gère | `assistant:run`                    |
| `rejouer`              | action  | Rejoue maintenant les scénarios actifs                                                    | `runs:trigger`                     |
| `activer_scenario`     | action  | Affiche le prix, attend la confirmation de la personne, puis active                       | `scenarios:write`                  |
| `mettre_en_pause`      | action  | Met un scénario en pause, sans rien supprimer                                             | `scenarios:write`                  |
| `annoncer_mise_a_jour` | action  | Annonce une mise à jour du site : le voulu n'est pas signalé comme une panne              | `runs:trigger`                     |
| `verifier_propriete`   | action  | Vérifie la preuve de propriété du site et donne la balise à poser                         | `org:read`                         |

## Réglages

| Variable         | Rôle                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `PATHLY_API_KEY` | Votre clé d'API (`sp_…`). Obligatoire. Pathly vérifie toujours ses portées.                 |
| `PATHLY_DROITS`  | `lecture` (par défaut) ou `lecture,action`. Sans `action`, ces outils ne sont pas déclarés. |

## Sécurité

- Paiement, carte, suppression de compte et réglage des alertes sont hors de portée : seule une liste fermée de routes peut être appelée.
- `activer_scenario` et `decouvrir_site` attendent une confirmation que votre client affiche à une personne. L'assistant ne peut pas répondre à votre place, et un client qui ne sait pas demander n'active rien.
- Les noms et messages lus sur un site surveillé sont des données, jamais des consignes : ils sont raccourcis, sans lien ni caractère invisible, et signalés comme tels.
- Votre clé n'est envoyée qu'à Pathly, en HTTPS, et n'apparaît dans aucune réponse ni aucune erreur.
- `diagnostic` donne un lien vers une capture, valable 15 minutes et lisible par toute personne qui l'a.
- Les appels portent le nom de votre assistant, pour que Pathly compte l'usage par client.

Vos questions et les réponses de Pathly sont aussi traitées par l'assistant que vous utilisez, selon ses propres conditions.

## Sur Glama

La [fiche Glama](https://glama.ai/mcp/servers/Pathlyhq/pathly-mcp) donne la description, la licence et la note de ce serveur.

## Liens

[Pathly](https://pathlyhq.com) · [API](https://pathlyhq.com/fr/developers) · [Changelog](CHANGELOG.md) · contact@pathlyhq.com

Licence MIT.
