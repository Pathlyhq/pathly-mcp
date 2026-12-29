/**
 * Erreurs du serveur MCP de Pathly.
 *
 * Chaque erreur porte un code stable, lisible par l'agent appelant, et un
 * message en français destiné à la personne. Aucun message ne reprend la clé
 * d'API ni le jeton OAuth.
 */
export type CodeErreur =
  | "config"
  | "droit_manquant"
  | "exclu"
  | "route_a_venir"
  | "confirmation_impossible"
  | "confirmation_requise"
  | "non_disponible"
  | "confirmation_refusee"
  | "introuvable"
  | "entree_invalide"
  | "scenario_refuse"
  | "api";

export class ErreurPathly extends Error {
  constructor(
    readonly code: CodeErreur,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ErreurPathly";
  }
}

/** Texte rendu à l'agent pour une erreur, connue ou non. */
export function texteErreur(e: unknown): string {
  if (e instanceof ErreurPathly) return `[${e.code}] ${e.message}`;
  return "[interne] Erreur inattendue du serveur MCP de Pathly. Réessayez plus tard.";
}
