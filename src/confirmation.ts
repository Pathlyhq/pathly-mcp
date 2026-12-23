import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ErreurPathly } from "./erreurs.js";

/**
 * Demande une confirmation à la personne ; rejette si elle n'est pas donnée.
 * `cle` désigne l'action précise (outil et cible) : un accord donné pour une
 * action n'en couvre jamais une autre, même décrite avec les mêmes mots.
 */
export type Confirmer = (message: string, cle: string) => Promise<void>;

/**
 * Confirmation humaine par l'« elicitation » MCP : c'est le client (Claude
 * Desktop, Cursor, VS Code…) qui affiche la question à la personne, pas
 * l'agent. Aucun paramètre d'outil ne peut la remplacer : un agent pourrait le
 * remplir seul. Un client qui ne sait pas demander n'active rien.
 */
export function confirmerPar(serveur: Server, lienEspaceClient: string): Confirmer {
  return async (message) => {
    if (!serveur.getClientCapabilities()?.elicitation) {
      throw new ErreurPathly(
        "confirmation_impossible",
        "Ce client MCP ne sait pas demander une confirmation à une personne. " +
          `Rien n'a été activé : faites-le dans votre espace client, ${lienEspaceClient}.`,
      );
    }
    const reponse = await serveur.elicitInput({
      mode: "form",
      message,
      requestedSchema: {
        type: "object",
        properties: {
          confirmer: {
            type: "boolean",
            title: "Je confirme",
            description: "Cochez pour confirmer. Sans réponse, rien n'est fait.",
          },
        },
        required: ["confirmer"],
      },
    });
    if (reponse.action !== "accept" || reponse.content?.confirmer !== true) {
      throw new ErreurPathly(
        "confirmation_refusee",
        "Non confirmé par la personne : rien n'a été fait.",
      );
    }
  };
}
