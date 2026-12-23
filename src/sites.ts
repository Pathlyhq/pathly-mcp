import { ErreurPathly } from "./erreurs.js";

/**
 * Nom d'hôte d'un site, sans `www.` : « exemple.fr », « https://www.exemple.fr/contact »
 * et « EXEMPLE.fr » désignent le même site.
 */
export function hoteDe(site: string): string {
  const brut = site.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(brut) ? brut : `https://${brut}`);
  } catch {
    throw new ErreurPathly("entree_invalide", `« ${site} » n'est pas une adresse de site.`);
  }
  if (!url.hostname.includes(".")) {
    throw new ErreurPathly("entree_invalide", `« ${site} » n'est pas une adresse de site.`);
  }
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

/** Vrai si l'adresse d'un scénario appartient au site. */
export function surLeSite(url: string | null | undefined, hote: string): boolean {
  if (!url) return false;
  try {
    return hoteDe(url) === hote;
  } catch {
    return false;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Refuse un identifiant qui n'est pas un UUID, avant tout appel. */
export function identifiant(valeur: string, quoi: string): string {
  if (!UUID.test(valeur)) {
    throw new ErreurPathly(
      "entree_invalide",
      `${quoi} « ${valeur} » n'est pas un identifiant Pathly.`,
    );
  }
  return valeur.toLowerCase();
}

/** Fréquence lisible : 300 → « toutes les 5 min ». */
export function libelleFrequence(sec: number | null | undefined): string | null {
  if (!sec) return null;
  if (sec % 86_400 === 0)
    return sec === 86_400 ? "une fois par jour" : `tous les ${sec / 86_400} jours`;
  if (sec % 3_600 === 0) return sec === 3_600 ? "toutes les heures" : `toutes les ${sec / 3_600} h`;
  if (sec % 60 === 0) return `toutes les ${sec / 60} min`;
  return `toutes les ${sec} s`;
}
