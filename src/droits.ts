/**
 * Droits du serveur MCP : lecture et action, séparés.
 *
 * - **lecture** : état, scénarios, historique, diagnostic, bilan, propositions.
 * - **action** : découvrir un site, rejouer, activer, mettre en pause, vérifier
 *   la propriété. Jamais accordé par défaut.
 *
 * Avec OAuth, les droits viennent des portées du jeton (`pathly:lecture`,
 * `pathly:action`). Avec une clé d'API, ils viennent de `PATHLY_DROITS` : la
 * clé garde de son côté ses propres portées, vérifiées par l'API.
 */
export type Droit = "lecture" | "action";

/** Portées OAuth reconnues, et le droit que chacune accorde. */
export const PORTEES_OAUTH: Readonly<Record<string, Droit>> = {
  "pathly:lecture": "lecture",
  "pathly:action": "action",
};

/** Mots anglais acceptés dans `PATHLY_DROITS`. */
const SYNONYMES: Readonly<Record<string, Droit>> = {
  read: "lecture",
  action: "action",
  actions: "action",
  lecture: "lecture",
};

/** Lit `PATHLY_DROITS` (« lecture », « lecture,action », « read,action »). Vide : lecture seule. */
export function droitsDepuisListe(valeur: string | undefined): Set<Droit> {
  const droits = new Set<Droit>();
  for (const brut of (valeur ?? "").split(/[\s,]+/)) {
    const droit = Object.hasOwn(SYNONYMES, brut.toLowerCase())
      ? SYNONYMES[brut.toLowerCase()]
      : undefined;
    if (droit) droits.add(droit);
  }
  if (droits.size === 0) droits.add("lecture");
  return droits;
}

/** Lit les portées d'un jeton OAuth. Aucune portée reconnue : aucun droit. */
export function droitsDepuisPortees(portees: string | undefined): Set<Droit> {
  const droits = new Set<Droit>();
  for (const portee of (portees ?? "").split(/\s+/)) {
    const droit = PORTEES_OAUTH[portee];
    if (droit) droits.add(droit);
  }
  return droits;
}
