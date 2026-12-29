import { z } from "zod";
import type { ClientApi } from "./api.js";
import type { Confirmer } from "./confirmation.js";
import { expliquer } from "./diagnostic.js";
import type { Droit } from "./droits.js";
import { ErreurPathly } from "./erreurs.js";
import { outilProposer } from "./outilProposer.js";
import { devis, NOMS_FREQUENCES, type Frequence } from "./prix.js";
import { hoteDe, identifiant, libelleFrequence, surLeSite } from "./sites.js";
import { duSite, guillemets } from "./texte.js";

/** Ce dont un outil a besoin pour s'exécuter. */
export type Contexte = {
  api: ClientApi;
  confirmer: Confirmer;
  /** Espace client, pour les gestes exclus du MCP. */
  espaceClient: string;
  /** Serveur distant : aucun prix ni offre dans les textes (règles des annuaires). */
  distant: boolean;
  maintenant: () => Date;
};

export type Outil = {
  nom: string;
  titre: string;
  /** Anglais puis français : l'agent appelant lit l'une ou l'autre. */
  description: string;
  /** Description du serveur distant, si elle diffère (aucun prix). */
  descriptionDistante?: string;
  /** Vrai si l'outil change un réglage existant du client. */
  modifie?: boolean;
  /** Vrai si le serveur distant ne le propose pas. */
  localSeulement?: boolean;
  /** Vrai si l'outil fait visiter un site sur Internet. */
  visite?: boolean;
  droit: Droit;
  schema: z.ZodRawShape;
  lectureSeule: boolean;
  executer: (args: Record<string, unknown>, ctx: Contexte) => Promise<Resultat>;
};

/** Résumé en une phrase pour la personne, et données pour l'agent. */
export type Resultat = { resume: string; donnees: Record<string, unknown> };

type Scenario = {
  id: string;
  name: string | null;
  type: string | null;
  url: string | null;
  enabled: boolean | null;
  intervalSec: number | null;
  lastStatus: string | null;
  mutedUntil: string | null;
};

type Incident = {
  id: string;
  monitor_id: string;
  monitor_name?: string | null;
  status: "open" | "resolved";
  title: string;
  opened_at: string;
  resolved_at: string | null;
  opened_run_id?: string | null;
};

type Run = { id: string; status: string; created_at: string; message?: string | null };

const PERIODES = { "24h": 1, "7j": 7, "30j": 30 } as const;
const MAX_SCENARIOS_HISTORIQUE = 20;
const MAX_REJEUX = 10;
/** Pages de 500 lignes lues au plus par liste d'une période : au-delà, la réponse dit « au moins ». */
const PAGES_PERIODE = 6;

/** Raisons rendues par l'API quand une découverte est impossible. */
const RAISONS_DECOUVERTE: Record<string, string> = {
  off: "la découverte est en pause pour le moment",
  url_blocked: "cette adresse n'est pas accessible depuis Internet",
  unreachable: "le site ne répond pas, ou refuse la visite",
  quota: "tous les essais de découverte du jour sont utilisés, réessayez demain",
};

const site = z
  .string()
  .min(3)
  .max(2000)
  .describe("Site address, e.g. example.com / Adresse du site");
const id = z.string().describe("Pathly scenario id (UUID) / Identifiant du scénario");

async function scenariosDuSite(api: ClientApi, adresse: string) {
  const hote = hoteDe(adresse);
  const tous = await api.lister<Scenario>("/v1/scenarios");
  return { hote, scenarios: tous.filter((s) => surLeSite(s.url, hote)) };
}

function vueScenario(s: Scenario) {
  return {
    id: s.id,
    nom: s.name === null ? null : duSite(s.name),
    type: s.type,
    adresse: s.url,
    actif: s.enabled === true,
    frequence: libelleFrequence(s.intervalSec),
    dernierResultat: s.lastStatus ?? "jamais joué",
    enSourdineJusquau: s.mutedUntil,
  };
}

const nomScenario = (s: Scenario) => guillemets(duSite(s.name ?? s.id));
const nomIncident = (i: Incident) => duSite(i.monitor_name ?? i.monitor_id);

const enEchec = (s: Scenario) => s.lastStatus !== null && s.lastStatus !== "ok";

function dureeMinutes(i: Incident, maintenant: Date): number {
  const fin = i.resolved_at ? new Date(i.resolved_at) : maintenant;
  return Math.max(0, Math.round((fin.getTime() - new Date(i.opened_at).getTime()) / 60_000));
}

async function scenarioPar(api: ClientApi, valeur: string): Promise<Scenario> {
  return enFrancais(
    api.appeler<Scenario>("GET", `/v1/scenarios/${identifiant(valeur, "Le scénario")}`),
  );
}

/** Un scénario absent, ou d'un autre compte : même réponse, dans les mots du client. */
async function enFrancais<T>(appel: Promise<T>): Promise<T> {
  try {
    return await appel;
  } catch (e) {
    if (e instanceof ErreurPathly && e.code === "introuvable") {
      throw new ErreurPathly("introuvable", "Scénario introuvable dans ce compte.", 404);
    }
    throw e;
  }
}

export const OUTILS: readonly Outil[] = [
  // -- Lecture ---------------------------------------------------------------
  {
    nom: "etat_du_site",
    titre: "État du site",
    description:
      "Tells whether the site works right now, or which outage is ongoing. / " +
      "Dit si le site marche en ce moment, ou quelle panne est en cours.",
    droit: "lecture",
    lectureSeule: true,
    schema: { site },
    async executer(args, { api, maintenant }) {
      const { hote, scenarios } = await scenariosDuSite(api, String(args.site));
      if (scenarios.length === 0) {
        return {
          resume: `Pathly ne surveille aucun scénario sur ${hote} dans ce compte.`,
          donnees: { site: hote, etat: "inconnu", scenarios: 0 },
        };
      }
      // Un scénario en pause ne vérifie rien : il ne compte ni au vert, ni en panne.
      const actifs = scenarios.filter((s) => s.enabled === true);
      const enPause = scenarios.length - actifs.length;
      if (actifs.length === 0) {
        return {
          resume:
            `Pathly ne vérifie pas ${hote} en ce moment : ` +
            `${enPause} scénario(s) en pause, aucun actif.`,
          donnees: { site: hote, etat: "en_pause", scenarios: 0, enPause },
        };
      }
      const ids = new Set(actifs.map((s) => s.id));
      const ouverts = (await api.lister<Incident>("/v1/incidents", {}, { pages: 2 })).filter(
        (i) => i.status === "open" && ids.has(i.monitor_id),
      );
      const echecs = actifs.filter(enEchec);
      const jamaisJoues = actifs.filter((s) => s.lastStatus === null).length;
      const touches = new Set([...ouverts.map((i) => i.monitor_id), ...echecs.map((s) => s.id)]);
      const panne = touches.size > 0;
      const attente = !panne && jamaisJoues === actifs.length;
      const suite =
        (jamaisJoues > 0 ? `, ${jamaisJoues} pas encore joué(s)` : "") +
        (enPause > 0 ? `, ${enPause} en pause` : "");
      return {
        resume: panne
          ? `Panne en cours sur ${hote} : ${touches.size} scénario(s) en échec${suite}.`
          : attente
            ? `Premier passage attendu sur ${hote} : ${jamaisJoues} scénario(s) pas encore joué(s).`
            : `Tout va bien sur ${hote} : ${actifs.length - jamaisJoues} scénario(s) au vert${suite}.`,
        donnees: {
          site: hote,
          etat: panne ? "panne" : attente ? "en_attente" : "ok",
          scenarios: actifs.length,
          enPause,
          jamaisJoues,
          pannes: ouverts.map((i) => ({
            incident: i.id,
            scenario: nomIncident(i),
            titre: duSite(i.title),
            depuis: i.opened_at,
            dureeMinutes: dureeMinutes(i, maintenant()),
          })),
          scenariosEnEchec: echecs.map((s) => ({
            id: s.id,
            nom: s.name === null ? null : duSite(s.name),
            resultat: s.lastStatus,
          })),
        },
      };
    },
  },
  {
    nom: "liste_scenarios",
    titre: "Scénarios du site",
    description:
      "Lists the site's scenarios: active or paused, frequency, last result. / " +
      "Liste les scénarios du site : actifs ou en pause, fréquence, dernier résultat.",
    droit: "lecture",
    lectureSeule: true,
    schema: { site },
    async executer(args, { api }) {
      const { hote, scenarios } = await scenariosDuSite(api, String(args.site));
      return {
        resume: `${scenarios.length} scénario(s) sur ${hote}.`,
        donnees: { site: hote, scenarios: scenarios.map(vueScenario) },
      };
    },
  },
  {
    nom: "historique",
    titre: "Historique du site",
    description:
      "Runs, outages and their durations over a period (24h, 7j = 7 days, 30j = 30 days). / " +
      "Passages, pannes et durées sur une période (24h, 7j ou 30j).",
    droit: "lecture",
    lectureSeule: true,
    schema: {
      site,
      periode: z
        .enum(["24h", "7j", "30j"])
        .default("7j")
        .describe("Period: 24h, 7j (7 days) or 30j (30 days) / Période"),
    },
    async executer(args, { api, maintenant }) {
      const { hote, scenarios } = await scenariosDuSite(api, String(args.site));
      const periode = args.periode as keyof typeof PERIODES;
      const maintenantDate = maintenant();
      const debut = maintenantDate.getTime() - PERIODES[periode] * 86_400_000;
      const avant = (date: string) => new Date(date).getTime() < debut;
      const suivis = scenarios.slice(0, MAX_SCENARIOS_HISTORIQUE);
      const parScenario = [];
      // Vrai si une liste a été coupée avant le début de la période.
      let partiel = false;
      const coupe = () => {
        partiel = true;
      };
      for (const s of suivis) {
        const runs = await api.lister<Run>(
          "/v1/runs",
          { scenarioId: s.id, limit: 500 },
          { arret: (r) => avant(r.created_at), pages: PAGES_PERIODE, coupe },
        );
        parScenario.push({
          id: s.id,
          nom: s.name === null ? null : duSite(s.name),
          passages: runs.length,
          echecs: runs.filter((r) => r.status !== "ok").length,
        });
      }
      const ids = new Set(suivis.map((s) => s.id));
      const pannes = (
        await api.lister<Incident>("/v1/incidents", {}, { arret: (i) => avant(i.opened_at), coupe })
      )
        .filter((i) => ids.has(i.monitor_id))
        .map((i) => ({
          incident: i.id,
          scenario: nomIncident(i),
          debut: i.opened_at,
          fin: i.resolved_at,
          dureeMinutes: dureeMinutes(i, maintenantDate),
        }));
      const passages = parScenario.reduce((n, s) => n + s.passages, 0);
      return {
        resume: `${hote}, ${periode} : ${partiel ? "au moins " : ""}${passages} passage(s), ${pannes.length} panne(s).`,
        donnees: {
          site: hote,
          periode,
          scenarios: parScenario,
          pannes,
          tronque: partiel || scenarios.length > MAX_SCENARIOS_HISTORIQUE,
        },
      };
    },
  },
  {
    nom: "diagnostic",
    titre: "Diagnostic d'une panne",
    description:
      "Probable cause of an incident, screenshot link and a message ready to forward to your web provider or developer. / " +
      "Cause probable d'une panne, lien vers la capture et message prêt à transférer à votre prestataire ou au développeur.",
    droit: "lecture",
    lectureSeule: true,
    schema: { incident: z.string().describe("Incident id (UUID) / Identifiant de la panne") },
    async executer(args, { api }) {
      const cible = identifiant(String(args.incident), "La panne");
      const incidents = await api.lister<Incident>("/v1/incidents");
      const incident = incidents.find((i) => i.id === cible);
      if (!incident) throw new ErreurPathly("introuvable", "Panne introuvable dans ce compte.");
      const [run, suivi] = await Promise.all([
        incident.opened_run_id
          ? api.appeler<{
              message?: string | null;
              screenshotUrl?: string | null;
              stepsNotPlayed?: number | null;
            }>("GET", `/v1/runs/${incident.opened_run_id}`)
          : null,
        // Scénario supprimé depuis : la panne garde son nom, sans adresse.
        scenarioPar(api, incident.monitor_id).catch(() => null),
      ]);
      const scenario = nomIncident(incident);
      const capture = run?.screenshotUrl ?? null;
      const e = expliquer({
        message: run?.message,
        site: suivi?.url ?? scenario,
        depuis: incident.opened_at,
        capture,
      });
      const enCours = incident.status === "open";
      return {
        resume: `${enCours ? "Panne en cours" : "Panne terminée"} sur ${guillemets(scenario)} : ${e.cause}`,
        donnees: {
          incident: incident.id,
          scenario,
          statut: enCours ? "en cours" : "terminée",
          depuis: incident.opened_at,
          fin: incident.resolved_at,
          causeProbable: e.cause,
          conseil: e.conseil,
          messageTechnique: run?.message ? duSite(run.message, 400) : null,
          capture,
          captureValable: capture ? "15 minutes" : null,
          etapesNonJouees: run?.stepsNotPlayed ?? null,
          messagePourPrestataire: { objet: e.message.subject, texte: e.message.body },
        },
      };
    },
  },
  {
    nom: "bilan",
    titre: "Bilan du mois",
    description:
      "Monthly report of the site: checks, journeys, incidents and availability. / " +
      "Bilan mensuel du site : vérifications, parcours, pannes et disponibilité.",
    droit: "lecture",
    lectureSeule: true,
    schema: {
      site,
      mois: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
        .describe("Month, YYYY-MM / Mois, AAAA-MM"),
    },
    async executer(args, { api }) {
      const hote = hoteDe(String(args.site));
      const mois = String(args.mois);
      const b = await api.appeler<{
        month: string;
        checks: number;
        journeys: number;
        stepsPerJourney: number;
        incidents: number;
        openAtEnd: number;
        availabilityPct: number | null;
        summary: string;
      }>("GET", `/v1/sites/${encodeURIComponent(hote)}/report`, { query: { month: mois } });
      return {
        resume:
          b.journeys === 0
            ? `Pas de bilan ${b.month} pour ${hote} : aucun scénario actif sur ce site.`
            : `Bilan ${b.month} de ${hote} : ${b.summary}`,
        donnees: {
          site: hote,
          mois: b.month,
          verifications: b.checks,
          parcours: b.journeys,
          etapesParParcours: b.stepsPerJourney,
          pannes: b.incidents,
          pannesEnCours: b.openAtEnd,
          disponibilitePct: b.availabilityPct,
        },
      };
    },
  },
  {
    nom: "propositions",
    titre: "Scénarios proposés",
    description:
      "Scenarios Pathly suggests for the site. With `essai` (from decouvrir_site): the discovery results, each replayed before being shown. Without it: open suggestions and coverage. / " +
      "Scénarios que Pathly propose pour le site. Avec l'`essai` rendu par decouvrir_site : les résultats de la découverte, chacun rejoué avant d'être montré. Sans lui : propositions ouvertes et couverture.",
    droit: "lecture",
    lectureSeule: true,
    schema: {
      site,
      essai: z
        .string()
        .optional()
        .describe("Discovery id from decouvrir_site / Identifiant rendu par decouvrir_site"),
    },
    async executer(args, { api, espaceClient }) {
      const hote = hoteDe(String(args.site));
      if (!args.essai) {
        // Sans essai : propositions ouvertes et couverture du site (L8).
        const v = await api.appeler<{
          coverage: { covered: number; total: number };
          optedOut: boolean;
          items: Array<{ id: string; phrase: string; actions: number; actif: boolean }>;
        }>("GET", `/v1/sites/${encodeURIComponent(hote)}/proposals`);
        const couverture = ` Couverture : ${v.coverage.covered} parcours sur ${v.coverage.total}.`;
        return {
          resume: v.optedOut
            ? `Vous avez demandé à Pathly de ne plus rien proposer pour ${hote}.${couverture}`
            : v.coverage.total === 0
              ? `Pathly n'a pas encore de proposition pour ${hote} : ce site n'a pas été exploré.`
              : `${v.items.length} vérification(s) proposée(s) pour ${hote}.${couverture}`,
          donnees: {
            site: hote,
            couverture: v.coverage,
            refusTotal: v.optedOut,
            propositions: v.items.map((i) => ({
              id: i.id,
              phrase: duSite(i.phrase),
              actions: i.actions,
              enEssai: i.actif,
            })),
          },
        };
      }
      const essai = identifiant(String(args.essai), "L'essai");
      const r = await api.appeler<{
        item: {
          status: string;
          startUrl: string;
          proposals: Array<{
            index: number;
            kind: string;
            steps?: unknown[];
            stoppedBefore?: string;
          }>;
          rejected: number;
        };
      }>("GET", `/v1/flow-assistant/trials/${essai}`);
      if (!surLeSite(r.item.startUrl, hote)) {
        throw new ErreurPathly("introuvable", `Cet essai ne porte pas sur ${hote}.`);
      }
      const pret = ["ready", "not_found"].includes(r.item.status);
      return {
        resume: pret
          ? r.item.proposals.length === 0
            ? `Pathly n'a trouvé aucun scénario à proposer sur ${hote}.`
            : `${r.item.proposals.length} scénario(s) proposé(s) pour ${hote}, tous rejoués avec succès. ` +
              `Pour les surveiller, ajoutez-les dans l'espace client : ${espaceClient}`
          : `Pathly explore encore ${hote} (${r.item.status}). Redemandez dans une minute.`,
        donnees: {
          site: hote,
          etat: r.item.status,
          propositions: r.item.proposals.map((p) => ({
            index: p.index,
            type: p.kind,
            etapes: p.steps?.length ?? 0,
            arreteAvant: p.stoppedBefore ? duSite(p.stoppedBefore) : null,
          })),
          ecartes: r.item.rejected,
        },
      };
    },
  },

  // -- Action ----------------------------------------------------------------
  {
    nom: "decouvrir_site",
    titre: "Découvrir un site",
    description:
      "Pathly visits the site and prepares scenarios (no payment, no form sent). Asks the person to confirm they manage the site. / " +
      "Pathly parcourt le site et prépare des scénarios (sans payer ni envoyer de formulaire). Demande à la personne de confirmer qu'elle gère le site.",
    droit: "action",
    lectureSeule: false,
    visite: true,
    schema: { url: z.string().min(3).max(2000).describe("Site address / Adresse du site") },
    async executer(args, { api, confirmer }) {
      const hote = hoteDe(String(args.url));
      const url = /^https?:\/\//i.test(String(args.url)) ? String(args.url) : `https://${hote}`;
      const detection = await api.appeler<{
        available: boolean;
        reason: string | null;
        siteKind?: string;
        remaining?: number;
      }>("POST", "/v1/flow-assistant/detect", { corps: { url } });
      if (!detection.available) {
        const raison =
          RAISONS_DECOUVERTE[String(detection.reason)] ?? "réessayez dans quelques minutes";
        return {
          resume: `Pathly ne peut pas découvrir ${hote} maintenant : ${raison}.`,
          donnees: { site: hote, disponible: false, raison: detection.reason },
        };
      }
      // Preuve de propriété : la vérification TXT ou balise par l'API est à
      // venir (verifier_propriete). En attendant, la personne le déclare elle-même.
      await confirmer(
        `Pathly va parcourir ${hote} pour préparer des scénarios : ` +
          "aucun paiement, aucun formulaire envoyé. Confirmez-vous gérer ce site ?",
        `decouvrir_site ${url}`,
      );
      const essai = await api.appeler<{ id: string }>("POST", "/v1/flow-assistant/trials", {
        corps: { url, confirmOwner: true },
      });
      return {
        resume: `Découverte de ${hote} lancée. Appelez propositions avec l'essai ${essai.id}.`,
        donnees: { site: hote, typeDeSite: detection.siteKind, essai: essai.id },
      };
    },
  },
  {
    nom: "rejouer",
    titre: "Rejouer",
    description:
      "Replays the site's active scenarios now, or one scenario, e.g. after a deploy or an update. / " +
      "Rejoue maintenant les scénarios actifs du site, ou un seul, par exemple après une mise à jour.",
    droit: "action",
    lectureSeule: false,
    visite: true,
    schema: {
      site: site.optional(),
      scenario: id.optional(),
    },
    async executer(args, { api }) {
      let cibles: Scenario[];
      if (args.scenario) {
        const s = await scenarioPar(api, String(args.scenario));
        if (s.enabled !== true)
          throw new ErreurPathly(
            "entree_invalide",
            `${nomScenario(s)} est en pause : la personne l'active d'abord dans l'espace client.`,
          );
        cibles = [s];
      } else if (args.site) {
        cibles = (await scenariosDuSite(api, String(args.site))).scenarios.filter(
          (s) => s.enabled === true,
        );
      } else {
        throw new ErreurPathly("entree_invalide", "Indiquez un site ou un scénario.");
      }
      if (cibles.length === 0) {
        return {
          resume: `Rien à rejouer : aucun scénario actif sur ${hoteDe(String(args.site))}.`,
          donnees: { relances: [], tronque: false },
        };
      }
      const relances = [];
      for (const s of cibles.slice(0, MAX_REJEUX)) {
        let r: { jobId: string | null };
        try {
          r = await api.appeler("POST", `/v1/scenarios/${s.id}/run`);
        } catch (e) {
          // Plafond atteint en route : ce qui est déjà relancé est rendu.
          if (relances.length && e instanceof ErreurPathly && e.status === 429) break;
          throw e;
        }
        relances.push({
          id: s.id,
          nom: s.name === null ? null : duSite(s.name),
          passage: r.jobId,
        });
      }
      return {
        resume: `${relances.length} scénario(s) relancé(s). Le résultat arrive en une à deux minutes.`,
        donnees: { relances, tronque: relances.length < cibles.length },
      };
    },
  },
  {
    nom: "activer_scenario",
    titre: "Activer un scénario",
    description:
      "Activates a scenario at a frequency. Shows the price and always asks the person to confirm before any cost. / " +
      "Active un scénario à une fréquence. Affiche le prix et demande toujours la confirmation de la personne avant tout coût.",
    droit: "action",
    lectureSeule: false,
    modifie: true,
    descriptionDistante:
      "Activates a scenario at a frequency, using a free slot of the account. Always asks the person to confirm in Pathly first. / " +
      "Active un scénario à une fréquence, sur une place libre du compte. Demande toujours d'abord la confirmation de la personne dans Pathly.",
    schema: {
      id,
      frequence: z
        .enum(NOMS_FREQUENCES)
        .describe("toutes_les_heures, toutes_les_15_min or toutes_les_5_min / Fréquence"),
    },
    async executer(args, { api, confirmer, distant }) {
      const scenario = await scenarioPar(api, String(args.id));
      const prix = devis(scenario.type, args.frequence as Frequence);
      await confirmer(
        `Activer ${nomScenario(scenario)} ${libelleFrequence(prix.intervalSec)}. ` +
          (distant
            ? "Il prend une place déjà libre dans votre compte : rien de plus n'est facturé. "
            : `Prix : ${prix.texte} `) +
          "Confirmez-vous ?",
        `activer_scenario ${scenario.id} ${prix.intervalSec}`,
      );
      const maj = await api.appeler<Scenario>("PATCH", `/v1/scenarios/${scenario.id}`, {
        corps: { enabled: true, intervalSec: prix.intervalSec },
      });
      return {
        resume: `${nomScenario(maj)} est actif, ${libelleFrequence(maj.intervalSec)}.`,
        donnees: { scenario: vueScenario(maj), ...(distant ? {} : { prix }) },
      };
    },
  },
  {
    nom: "mettre_en_pause",
    titre: "Mettre en pause",
    description:
      "Pauses a scenario: it stops running, nothing is deleted. / " +
      "Met un scénario en pause : il ne tourne plus, rien n'est supprimé.",
    droit: "action",
    lectureSeule: false,
    modifie: true,
    schema: { id },
    async executer(args, { api, confirmer, distant }) {
      const cible = identifiant(String(args.id), "Le scénario");
      // À distance, l'assistant lit des textes venus du site : jamais de silence sans la personne.
      if (distant) {
        await confirmer(
          `Mettre en pause ${nomScenario(await scenarioPar(api, cible))} : il ne sera plus vérifié ` +
            "et vous ne recevrez plus d'alerte pour lui. Confirmez-vous ?",
          `mettre_en_pause ${cible}`,
        );
      }
      const maj = await enFrancais(
        api.appeler<Scenario>("PATCH", `/v1/scenarios/${cible}`, { corps: { enabled: false } }),
      );
      return {
        resume: `${nomScenario(maj)} est en pause.`,
        donnees: { scenario: vueScenario(maj) },
      };
    },
  },
  {
    nom: "annoncer_mise_a_jour",
    titre: "Annoncer une mise à jour",
    description:
      "Tells Pathly about an update of the site, before or after the release: what changes, when, " +
      "affected pages and the full changelog. Pathly adapts its tests, softens alerts during the update " +
      "and separates intended changes from likely regressions. / " +
      "Prévient Pathly d'une mise à jour du site, avant ou après la mise en ligne : ce qui change, quand, " +
      "les pages touchées et le changelog intégral. Pathly adapte ses tests, adoucit les alertes pendant " +
      "la mise à jour et sépare le voulu des régressions probables.",
    droit: "action",
    lectureSeule: false,
    modifie: true,
    visite: true,
    schema: {
      site,
      description: z
        .string()
        .max(500)
        .optional()
        .describe("What changes, 500 characters at most / Ce qui change"),
      prevu_le: z
        .string()
        .optional()
        .describe("Planned release time, ISO 8601, within 30 days / Heure prévue"),
      pages: z
        .array(z.string().max(300))
        .max(20)
        .optional()
        .describe("Affected pages, e.g. /cart / Pages touchées"),
      changelog: z
        .string()
        .max(100_000)
        .optional()
        .describe(
          "Full changelog: free text, Keep a Changelog, commits or release notes; kept private / " +
            "Changelog intégral, gardé privé",
        ),
      version: z
        .string()
        .max(40)
        .optional()
        .describe("Version number, shown as is, e.g. v2.4.0 / Numéro de version, affiché tel quel"),
      lien_commit: z
        .string()
        .max(500)
        .regex(/^https?:\/\/[^\s/@?#]+(?:[/?#]\S*)?$/i)
        .optional()
        .describe("Link to the commit or release / Lien vers le commit ou la version"),
    },
    async executer(args, { api, confirmer, distant }) {
      const hote = hoteDe(String(args.site));
      // Une annonce adoucit les alertes jusqu'à 6 heures après l'heure prévue.
      if (distant) {
        const prevu = args.prevu_le ? duSite(String(args.prevu_le), 40) : "";
        await confirmer(
          `Annoncer une mise à jour de ${hote}${prevu ? `, prévue le ${prevu}` : ", maintenant"} : ` +
            "Pathly rejoue les parcours et adoucit les alertes de ce site jusqu'à 6 heures après. " +
            "Confirmez-vous ?",
          `annoncer_mise_a_jour ${hote} ${prevu}`,
        );
      }
      const corps: Record<string, unknown> = { source: "mcp" };
      for (const champ of [
        "description",
        "prevu_le",
        "pages",
        "changelog",
        "version",
        "lien_commit",
      ] as const) {
        const v = args[champ];
        if (v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)) corps[champ] = v;
      }
      const r = await api.appeler<{ status?: string; planned_at?: string | null }>(
        "POST",
        `/v1/sites/${hote}/deployed`,
        { corps },
      );
      const attente = r.status === "announced";
      return {
        resume: attente
          ? `Mise à jour de ${hote} annoncée. Pathly garde l'annonce et rejouera les parcours après l'heure prévue.`
          : `Mise à jour de ${hote} notée. Pathly rejoue les parcours et sépare le voulu des régressions probables.`,
        donnees: { site: hote, ...r },
      };
    },
  },
  {
    nom: "verifier_propriete",
    titre: "Vérifier la propriété du site",
    description:
      "Checks now the ownership proof of the site (DNS TXT record, HTML tag or file) and returns its state and how to prove it. / " +
      "Vérifie maintenant la preuve de propriété du site (enregistrement TXT, balise ou fichier), et dit comment la donner.",
    droit: "action",
    lectureSeule: false,
    visite: true,
    schema: { site },
    async executer(args, { api }) {
      const hote = hoteDe(String(args.site));
      const p = await api.appeler<{
        site: string;
        verified: boolean;
        verifiedAt: string | null;
        method: string | null;
        lastCheckAt: string | null;
        metaTag: string;
      }>("GET", `/v1/sites/${encodeURIComponent(hote)}/ownership-proof`, {
        query: { check: "true" },
      });
      return {
        resume: p.verified
          ? `La propriété de ${hote} est prouvée (${p.method}).`
          : `La propriété de ${hote} n'est pas encore prouvée. Posez cette balise dans le <head> de la page d'accueil, puis redemandez : ${p.metaTag}`,
        donnees: {
          site: p.site,
          prouve: p.verified,
          methode: p.method,
          prouveLe: p.verifiedAt,
          derniereVerification: p.lastCheckAt,
          balise: p.metaTag,
        },
      };
    },
  },
  outilProposer(),
];
