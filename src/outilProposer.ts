import { z } from "zod";
import { ErreurPathly } from "./erreurs.js";
import type { Contexte, Outil, Resultat } from "./outils.js";
import { hoteDe, identifiant } from "./sites.js";
import { duSite } from "./texte.js";

/**
 * L'assistant écrit un scénario, Pathly l'essaie dans un vrai navigateur et
 * rend la preuve, ou l'étape à corriger. Le format et les refus sont ceux de
 * l'API : ce fichier les décrit, il ne les contrôle pas à sa place.
 *
 * Rien de propre à un assistant : un outil MCP ordinaire, lu par tous.
 */

/** Quand s'en servir sans qu'on le demande : dit par le serveur à tout client MCP. */
export const CONSIGNE_PROPOSER =
  "Without being asked, call proposer_scenario when you (1) build or change a critical feature " +
  "(payment, sign-in, sign-up, form), (2) fix a bug or a crash: write the scenario that would have " +
  "caught it, or (3) release: replay with annoncer_mise_a_jour and add what is missing. Never send " +
  "source code or a secret. Stop once Pathly has proven it: the person activates it. / " +
  "Sans qu'on vous le demande, appelez proposer_scenario quand vous (1) créez ou changez une fonction " +
  "critique (paiement, connexion, inscription, formulaire), (2) corrigez un bug ou un plantage : écrivez " +
  "le scénario qui l'aurait vu, (3) mettez en ligne : rejouez avec annoncer_mise_a_jour et complétez. " +
  "N'envoyez jamais de code source ni de secret. Arrêtez-vous une fois la preuve rendue : la personne active.";

/** Attente dans un appel : assez pour un scénario court, sans bloquer un client pressé. */
export const ATTENTE = { totalMs: 25_000, pasMs: 1_500 };

const texte = (max: number) => z.string().min(1).max(max);
const element = texte(300).describe("CSS selector only / Sélecteur CSS, ex. #contact button");

export const ETAPE = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("ouvrir"), adresse: texte(2000) }),
  z.strictObject({ action: z.literal("cliquer"), element, texte: texte(120).optional() }),
  z.strictObject({
    action: z.literal("remplir"),
    element,
    donnee: z
      .enum([
        "email",
        "nom",
        "telephone",
        "sujet",
        "message",
        "recherche",
        "texte",
        "adresse_web",
        "nombre",
      ])
      .describe("Kind of test value; never a real value / Sorte de valeur de test"),
  }),
  z.strictObject({ action: z.literal("attendre"), texte: texte(300) }),
  z.strictObject({ action: z.literal("attendre_element"), element }),
  z.strictObject({ action: z.literal("verifier_texte"), texte: texte(300) }),
  z.strictObject({ action: z.literal("verifier_element"), element }),
  z.strictObject({ action: z.literal("verifier_adresse"), contient: texte(300) }),
]);

type Etat = {
  etat: "en_cours" | "prouve" | "bloque" | "echec";
  scenario?: { id: string; nom: string } | null;
  preuve?: { le: string; dureeMs: number; etapes: number; captures: number };
  etape?: number | null;
  raison?: string;
  conseil?: string;
};

/** L'API demande que la personne confirme le site : elle seule peut le dire. */
const SITE_A_CONFIRMER = /doit confirmer qu'elle gère ce site/;

/**
 * Refus d'un scénario (à corriger, déjà suivi, file pleine) : jamais une
 * question d'offre. Il cite parfois un nom de scénario, lu sur le site : une
 * seule ligne, sans lien.
 */
function refusLisible(e: unknown): unknown {
  return e instanceof ErreurPathly && [409, 422, 429].includes(e.status ?? 0)
    ? new ErreurPathly("scenario_refuse", duSite(e.message, 1500), e.status)
    : e;
}

function resultat(essai: string, e: Etat, espaceClient: string): Resultat {
  const donnees = { essai, ...e };
  if (e.etat === "en_cours")
    return {
      resume: `L'essai tourne encore. Rappelez proposer_scenario avec seulement essai : ${essai}.`,
      donnees,
    };
  if (e.etat === "prouve") {
    const p = e.preuve!;
    return {
      resume:
        `Prouvé : ${p.etapes} étapes jouées dans un vrai navigateur en ${Math.round(p.dureeMs / 1000)} s, ${p.captures} captures. ` +
        (e.scenario
          ? `Il attend en pause dans l'espace client : ${espaceClient}. Rien n'est activé. `
          : "Son rangement dans l'espace client se termine. ") +
        "Seule la personne décide de l'activer.",
      donnees,
    };
  }
  if (e.etat === "bloque")
    return {
      resume: `Bloqué${e.etape ? ` à l'étape ${e.etape}` : ""}. ${e.conseil} Corrigez, puis proposez-le de nouveau.`,
      donnees,
    };
  return { resume: e.conseil!, donnees };
}

/** Relit l'essai jusqu'à sa fin, ou rend la main avec son identifiant. */
async function suivre(api: Contexte["api"], essai: string, attente: typeof ATTENTE): Promise<Etat> {
  for (let passe = 0; ; passe += attente.pasMs) {
    const e = await api.appeler<Etat>("GET", `/v1/scenario-proposals/${essai}`);
    if (e.etat !== "en_cours" || passe >= attente.totalMs) return e;
    await new Promise((r) => setTimeout(r, attente.pasMs));
  }
}

const CHAMPS = [
  "nom",
  "adresse",
  "etapes",
  "pourquoi",
  "objectif",
  "reussite",
  "version",
  "garder_les_deux",
] as const;
const REQUIS = CHAMPS.slice(0, 6);

export function outilProposer(attente = ATTENTE): Outil {
  return {
    nom: "proposer_scenario",
    titre: "Proposer un scénario",
    description:
      "Give Pathly a scenario you wrote. Pathly tries it in a real browser and returns the proof, or the step that blocks and why, so you can fix it and retry (30 tries a day). Nothing is sent, paid or booked: end with a check before that button. Once proven, it waits paused in the person's account. Only the fields below are sent: no source code, no secret. To read a running try again, pass only `essai`. / " +
      "Donnez à Pathly un scénario que vous avez écrit. Pathly l'essaie dans un vrai navigateur et rend la preuve, ou l'étape qui bloque et pourquoi, pour corriger et recommencer (30 essais par jour). Rien n'est envoyé, payé ni réservé : finissez par une vérification avant ce bouton. Prouvé, il attend en pause dans l'espace client. Seuls les champs ci-dessous partent : ni code source, ni secret. Pour relire un essai en cours, donnez seulement `essai`.",
    droit: "action",
    lectureSeule: false,
    visite: true,
    // Relecture de sécurité du 23/12 : pas à distance pour l'instant.
    localSeulement: true,
    schema: {
      nom: texte(120).optional().describe("What the visitor does / Ce que fait le visiteur"),
      adresse: texte(2000)
        .optional()
        .describe(
          "Public page where it starts / Page publique de départ, en ligne ou préproduction",
        ),
      etapes: z
        .array(ETAPE)
        .min(1)
        .max(20)
        .optional()
        .describe("Steps, the last one a check / Étapes, la dernière vérifie"),
      pourquoi: z
        .enum(["nouvelle_fonction", "correction", "incident", "mise_en_ligne"])
        .optional()
        .describe("Why this scenario / Pourquoi ce scénario"),
      objectif: texte(200)
        .optional()
        .describe("What the visitor must achieve / Ce que le visiteur doit réussir"),
      reussite: texte(200)
        .optional()
        .describe("How we see it worked / À quoi on voit que c'est réussi"),
      version: texte(40).optional().describe("Release concerned / Version concernée"),
      garder_les_deux: z
        .literal(true)
        .optional()
        .describe("Keep both after a similar one was reported / Garder les deux"),
      essai: z.string().optional().describe("Read a running try / Relire un essai en cours"),
    },
    async executer(args, { api, confirmer, espaceClient }) {
      if (args.essai !== undefined) {
        const essai = identifiant(String(args.essai), "Le numéro");
        return resultat(essai, await suivre(api, essai, attente), espaceClient);
      }
      const manquants = REQUIS.filter((c) => args[c] === undefined);
      if (manquants.length)
        throw new ErreurPathly("entree_invalide", `Il manque : ${manquants.join(", ")}.`);
      const corps: Record<string, unknown> = {};
      for (const c of CHAMPS) if (args[c] !== undefined) corps[c] = args[c];
      const deposer = (plus: object = {}) =>
        api.appeler<{ id: string; remaining: number }>("POST", "/v1/scenario-proposals", {
          corps: { ...corps, ...plus },
        });
      let essai: { id: string; remaining: number };
      try {
        essai = await deposer();
      } catch (e) {
        if (!(e instanceof ErreurPathly) || !SITE_A_CONFIRMER.test(e.message))
          throw refusLisible(e);
        const hote = hoteDe(String(args.adresse));
        // L'accord vaut pour ce site seulement. À distance, il se donne dans Pathly.
        await confirmer(
          `Pathly va essayer un scénario sur ${hote}, sans rien envoyer ni payer. Confirmez-vous gérer ce site ?`,
          `proposer_scenario ${hote}`,
        );
        essai = await deposer({ site_confirme: true });
      }
      const r = resultat(essai.id, await suivre(api, essai.id, attente), espaceClient);
      return { ...r, donnees: { ...r.donnees, essaisRestants: essai.remaining } };
    },
  };
}
