import { ErreurPathly } from "./erreurs.js";
import { droitsDepuisListe, droitsDepuisPortees, type Droit } from "./droits.js";

export const API_PAR_DEFAUT = "https://api.pathlyhq.com";
export const SITE_PAR_DEFAUT = "https://pathlyhq.com";

export type Jeton = { type: "oauth" | "cle"; valeur: string };

export type ConfigMcp = {
  apiUrl: string;
  /** Adresse du site, pour renvoyer la personne vers son espace client. */
  siteUrl: string;
  jeton: Jeton;
  droits: ReadonlySet<Droit>;
};

/**
 * Une clé ou un jeton ne part jamais en clair : HTTPS obligatoire, sauf vers
 * la machine locale (développement et tests).
 */
function adresseSure(brute: string, nom: string): string {
  let url: URL;
  try {
    url = new URL(brute);
  } catch {
    throw new ErreurPathly("config", `${nom} n'est pas une adresse valide.`);
  }
  const locale = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(locale && url.protocol === "http:")) {
    throw new ErreurPathly("config", `${nom} doit commencer par https://.`);
  }
  return url.origin;
}

/**
 * Lit la configuration dans l'environnement.
 *
 * - `PATHLY_OAUTH_TOKEN` (prioritaire) et `PATHLY_OAUTH_SCOPES` : jeton OAuth
 *   et ses portées (`pathly:lecture`, `pathly:action`).
 * - sinon `PATHLY_API_KEY` (préfixe `sp_`) et `PATHLY_DROITS` (`lecture` par
 *   défaut, `lecture,action` pour les outils d'action).
 * - `PATHLY_API_URL`, `PATHLY_SITE_URL` : production par défaut.
 */
export function lireConfig(env: Record<string, string | undefined>): ConfigMcp {
  const apiUrl = adresseSure(env.PATHLY_API_URL || API_PAR_DEFAUT, "PATHLY_API_URL");
  const siteUrl = adresseSure(env.PATHLY_SITE_URL || SITE_PAR_DEFAUT, "PATHLY_SITE_URL");
  const oauth = env.PATHLY_OAUTH_TOKEN?.trim();
  if (oauth) {
    const droits = droitsDepuisPortees(env.PATHLY_OAUTH_SCOPES);
    if (droits.size === 0) {
      throw new ErreurPathly(
        "config",
        "Le jeton OAuth ne porte aucune portée Pathly (pathly:lecture ou pathly:action).",
      );
    }
    return { apiUrl, siteUrl, jeton: { type: "oauth", valeur: oauth }, droits };
  }
  const cle = env.PATHLY_API_KEY?.trim();
  if (!cle) {
    throw new ErreurPathly(
      "config",
      "Aucune clé : renseignez PATHLY_API_KEY (Développeur, Clés d'API) ou PATHLY_OAUTH_TOKEN.",
    );
  }
  if (!cle.startsWith("sp_")) {
    throw new ErreurPathly("config", "PATHLY_API_KEY doit commencer par sp_.");
  }
  return {
    apiUrl,
    siteUrl,
    jeton: { type: "cle", valeur: cle },
    droits: droitsDepuisListe(env.PATHLY_DROITS),
  };
}
