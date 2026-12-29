import type { Droit } from "./droits.js";
import { ErreurPathly } from "./erreurs.js";

/**
 * Liste blanche des appels REST que le serveur MCP peut faire.
 *
 * Tout ce qui n'y figure pas est refusé avant de partir vers l'API, quelle
 * que soit la clé : le serveur MCP ne paie rien, ne change aucune carte, ne
 * supprime aucun compte ni aucun scénario, et ne touche pas aux alertes. Ces
 * gestes se font seulement dans l'espace client.
 */
export type Methode = "GET" | "POST" | "PATCH";

type RouteAutorisee = {
  methode: Methode;
  chemin: RegExp;
  droit: Droit;
  /** Champs du corps acceptés (écritures seulement). */
  champs?: readonly string[];
};

const ID = "[0-9a-f-]{36}";
/** Nom d'hôte d'un site, tel que le rend `hoteDe` (`exemple.fr`). */
const HOTE = "[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?";

export const ROUTES_AUTORISEES: readonly RouteAutorisee[] = [
  { methode: "GET", chemin: /^\/v1\/scenarios$/, droit: "lecture" },
  { methode: "GET", chemin: new RegExp(`^/v1/scenarios/${ID}$`), droit: "lecture" },
  { methode: "GET", chemin: /^\/v1\/runs$/, droit: "lecture" },
  { methode: "GET", chemin: new RegExp(`^/v1/runs/${ID}$`), droit: "lecture" },
  { methode: "GET", chemin: /^\/v1\/incidents$/, droit: "lecture" },
  { methode: "GET", chemin: new RegExp(`^/v1/flow-assistant/trials/${ID}$`), droit: "lecture" },
  { methode: "GET", chemin: new RegExp(`^/v1/sites/${HOTE}/proposals$`), droit: "lecture" },
  { methode: "GET", chemin: new RegExp(`^/v1/sites/${HOTE}/report$`), droit: "lecture" },
  // La lecture ouvre la preuve si elle n'existe pas, et `check` lance une
  // vérification DNS : c'est une action, comme dans l'outil.
  { methode: "GET", chemin: new RegExp(`^/v1/sites/${HOTE}/ownership-proof$`), droit: "action" },
  {
    methode: "POST",
    chemin: /^\/v1\/flow-assistant\/detect$/,
    droit: "action",
    champs: ["url"],
  },
  {
    methode: "POST",
    chemin: /^\/v1\/flow-assistant\/trials$/,
    droit: "action",
    champs: ["url", "confirmOwner"],
  },
  { methode: "POST", chemin: new RegExp(`^/v1/scenarios/${ID}/run$`), droit: "action" },
  {
    // Annonce de mise à jour (V7) : rejoue les parcours, ne touche à rien d'autre.
    methode: "POST",
    chemin: new RegExp(`^/v1/sites/${HOTE}/deployed$`),
    droit: "action",
    champs: ["source", "description", "prevu_le", "pages", "changelog", "version", "lien_commit"],
  },
  {
    // Scénario écrit par l'assistant : essayé, rangé en pause, jamais activé.
    methode: "POST",
    chemin: /^\/v1\/scenario-proposals$/,
    droit: "action",
    champs: [
      "nom",
      "adresse",
      "etapes",
      "pourquoi",
      "objectif",
      "reussite",
      "version",
      "garder_les_deux",
      "site_confirme",
    ],
  },
  { methode: "GET", chemin: new RegExp(`^/v1/scenario-proposals/${ID}$`), droit: "action" },
  {
    methode: "PATCH",
    chemin: new RegExp(`^/v1/scenarios/${ID}$`),
    droit: "action",
    // Activer, mettre en pause, changer la fréquence. Rien d'autre : ni la
    // gravité, ni les alertes, ni les étapes.
    champs: ["enabled", "intervalSec"],
  },
];

/**
 * Sujets exclus du MCP, pour les textes et les tests : aucun outil ne les
 * nomme et aucune route qui les sert n'est dans la liste blanche.
 */
export const EXCLUS = [
  "paiement",
  "changement de carte",
  "suppression de compte",
  "modification des alertes",
] as const;

/** Vérifie un appel ; rend le droit qu'il exige. */
export function routeAutorisee(methode: string, chemin: string, corps?: unknown): Droit {
  const route = ROUTES_AUTORISEES.find((r) => r.methode === methode && r.chemin.test(chemin));
  if (!route) {
    throw new ErreurPathly(
      "exclu",
      `${methode} ${chemin} n'est pas permis depuis un agent IA. ` +
        "Paiement, carte, suppression de compte et alertes se gèrent seulement dans l'espace client.",
    );
  }
  if (corps !== undefined) {
    const autorises = route.champs ?? [];
    const enTrop = Object.keys(corps as Record<string, unknown>).filter(
      (c) => !autorises.includes(c),
    );
    if (enTrop.length > 0) {
      throw new ErreurPathly(
        "exclu",
        `Champs non permis depuis un agent IA : ${enTrop.join(", ")}.`,
      );
    }
  }
  return route.droit;
}
