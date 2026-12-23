/**
 * Serveur MCP de Pathly, l'agent IA de test.
 *
 * Couche fine au-dessus de l'API REST `/v1` : aucune logique métier, une liste
 * blanche de routes, des droits séparés en lecture et en action, et une
 * confirmation humaine avant tout coût.
 */
export { creerServeur, INSTRUCTIONS, type OptionsServeur } from "./serveur.js";
export { lireConfig, type ConfigMcp } from "./config.js";
export { ClientApi, SOURCE, VERSION, nomClient } from "./api.js";
export { OUTILS, type Outil } from "./outils.js";
export { EXCLUS, ROUTES_AUTORISEES, routeAutorisee } from "./exclusions.js";
export { devis, FREQUENCES, grilleLisible } from "./prix.js";
export { droitsDepuisListe, droitsDepuisPortees, PORTEES_OAUTH, type Droit } from "./droits.js";
export { ErreurPathly, type CodeErreur } from "./erreurs.js";
export type { Confirmer } from "./confirmation.js";
