import { SCENARIO_GRID_V7 } from "./partage/grille.js";

/**
 * Prix affiché avant une activation. Les montants viennent de `plans.ts`
 * (`SCENARIO_GRID_V7`), seule source des prix : rien n'est écrit ici.
 */
export const FREQUENCES = {
  toutes_les_heures: 3_600,
  toutes_les_15_min: 900,
  toutes_les_5_min: 300,
} as const;

export type Frequence = keyof typeof FREQUENCES;

export const NOMS_FREQUENCES = Object.keys(FREQUENCES) as [Frequence, ...Frequence[]];

export type Devis = {
  frequence: Frequence;
  intervalSec: number;
  /** Prix HT par mois, ou `null` si la grille ne couvre pas ce type de scénario. */
  mensuelHtEur: number | null;
  annuelHtEur: number | null;
  texte: string;
};

const euros = (n: number) => `${n.toLocaleString("fr-FR")} € HT`;

/** Prix d'un scénario à cette fréquence, selon la grille de la V7. */
export function devis(type: string | null | undefined, frequence: Frequence): Devis {
  const intervalSec = FREQUENCES[frequence];
  const palier = SCENARIO_GRID_V7.tiers.find((t) => t.intervalSec === intervalSec);
  if (type === "browser" && palier) {
    return {
      frequence,
      intervalSec,
      mensuelHtEur: palier.monthlyEur,
      annuelHtEur: palier.annualEur,
      texte:
        `${euros(palier.monthlyEur)} par mois pour ce scénario ` +
        `(ou ${euros(palier.annualEur)} par an, 2 mois offerts). ` +
        `Pendant l'essai de ${SCENARIO_GRID_V7.trialDays} jours, rien n'est prélevé. ` +
        "Sans place libre dans l'essai ou l'abonnement, Pathly refuse et ne facture rien.",
    };
  }
  return {
    frequence,
    intervalSec,
    mensuelHtEur: null,
    annuelHtEur: null,
    texte:
      "Ce type de scénario n'a pas de prix dans la grille publique : " +
      "le montant exact s'affiche dans votre espace client avant tout prélèvement.",
  };
}

/** Grille lisible, servie comme ressource MCP. */
export function grilleLisible() {
  return {
    devise: "EUR",
    taxes: "HT",
    parScenarioEtParMois: SCENARIO_GRID_V7.tiers.map((t) => ({
      intervalSec: t.intervalSec,
      mensuelHtEur: t.monthlyEur,
      annuelHtEur: t.annualEur,
    })),
    essaiJours: SCENARIO_GRID_V7.trialDays,
    essaiScenarios: SCENARIO_GRID_V7.trialScenarios,
  };
}
