import { diagnose, providerMessage } from "./partage/diagnosticV7.js";
import { failureCauseOf } from "./partage/failureCause.js";

/**
 * Cause en mots simples et message pour le prestataire, avec le même code que
 * l'espace client et l'e-mail d'alerte (`@pathly/shared`). La cause est relue
 * dans le message de l'exécution : `triage_reason` dit seulement pourquoi
 * Pathly a confirmé la panne (« deux fois de suite »), jamais ce qui a cassé.
 */
export function expliquer(entree: {
  message: string | null | undefined;
  site: string;
  depuis: string;
  capture: string | null;
}) {
  // Statut d'échec : une cause est toujours rendue, « inconnue » comprise.
  const cause = failureCauseOf({ status: "fail", message: entree.message })!;
  const diagnosis = diagnose({ code: cause.code, params: cause.params }, "fr");
  const message = providerMessage({
    diagnosis,
    site: entree.site,
    since: entree.depuis,
    lang: "fr",
    timeZone: "Europe/Paris",
    captureUrl: entree.capture,
  });
  return { titre: diagnosis.title, cause: diagnosis.cause, conseil: diagnosis.advice, message };
}
