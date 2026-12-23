import type { ConfigMcp } from "./config.js";
import type { Droit } from "./droits.js";
import { ErreurPathly } from "./erreurs.js";
import { routeAutorisee, type Methode } from "./exclusions.js";

export const VERSION = "0.1.0";

/** Source envoyée à chaque appel : Pathly compte l'usage par assistant. */
export const SOURCE = "agent-ia";

export type DependancesApi = {
  fetch?: typeof globalThis.fetch;
  /** Nom du client MCP (Claude Desktop, Cursor…), lu à chaque appel. */
  clientMcp?: () => string | undefined;
  /** Clé d'idempotence des écritures rejouables. */
  cleIdempotence?: () => string;
};

/** Garde un nom de client lisible et sans caractère de contrôle. */
export function nomClient(brut: string | undefined): string {
  const propre = (brut ?? "")
    .replace(/[^\x20-\x7e]/g, "")
    .trim()
    .slice(0, 64);
  return propre || "inconnu";
}

/** Une route absente répond 404 sans corps métier : Fastify dit « Route … not found ». */
function routeInconnue(corps: unknown): boolean {
  const message = (corps as { message?: unknown } | null)?.message;
  return typeof message === "string" && /^Route .+ not found$/.test(message);
}

/** Corps JSON d'une réponse, ou `null` s'il est vide ou illisible. */
function lireJson(texte: string): unknown {
  try {
    return texte ? JSON.parse(texte) : null;
  } catch {
    return null;
  }
}

export type Appel = {
  query?: Record<string, string | number | undefined>;
  corps?: Record<string, unknown>;
};

/**
 * Client REST minimal de l'API `/v1`, sans logique métier.
 *
 * Il impose la liste blanche (`exclusions.ts`), le droit de chaque route, et
 * marque chaque requête comme venant d'un agent IA, avec le nom du client MCP.
 */
export class ClientApi {
  private readonly fetch: typeof globalThis.fetch;

  constructor(
    private readonly config: ConfigMcp,
    private readonly deps: DependancesApi = {},
  ) {
    this.fetch = deps.fetch ?? globalThis.fetch;
  }

  /** Droits accordés à cette session. */
  get droits(): ReadonlySet<Droit> {
    return this.config.droits;
  }

  async appeler<T>(methode: Methode, chemin: string, appel: Appel = {}): Promise<T> {
    const droit = routeAutorisee(methode, chemin, appel.corps);
    if (!this.config.droits.has(droit)) {
      throw new ErreurPathly(
        "droit_manquant",
        `Le droit « ${droit} » n'est pas accordé à ce serveur MCP.`,
      );
    }
    const url = new URL(chemin, this.config.apiUrl);
    for (const [k, v] of Object.entries(appel.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
    const client = nomClient(this.deps.clientMcp?.());
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.config.jeton.valeur}`,
      Accept: "application/json",
      "User-Agent": `pathly-mcp/${VERSION} (${SOURCE}; client=${client})`,
      "X-Pathly-Source": SOURCE,
      "X-Pathly-Mcp-Client": client,
    };
    if (appel.corps !== undefined) headers["Content-Type"] = "application/json";
    if (methode === "POST" && this.deps.cleIdempotence) {
      headers["Idempotency-Key"] = this.deps.cleIdempotence();
    }
    let reponse: Response;
    try {
      reponse = await this.fetch(url, {
        method: methode,
        headers,
        body: appel.corps === undefined ? undefined : JSON.stringify(appel.corps),
      });
    } catch {
      throw new ErreurPathly("api", "L'API Pathly ne répond pas. Réessayez dans un instant.");
    }
    const corps = lireJson(await reponse.text());
    if (reponse.ok) return corps as T;
    if (reponse.status === 404 && routeInconnue(corps)) {
      throw new ErreurPathly(
        "route_a_venir",
        `V7, route à venir : ${methode} ${chemin} n'existe pas encore dans l'API Pathly.`,
        404,
      );
    }
    if (reponse.status === 401) {
      throw new ErreurPathly(
        "api",
        "Clé ou jeton refusé par Pathly (absent, révoqué ou expiré).",
        401,
      );
    }
    const message = (corps as { error?: unknown } | null)?.error;
    const portee = typeof message === "string" && /porte pas la portée ([\w:]+)/.exec(message);
    if (reponse.status === 403 && portee) {
      throw new ErreurPathly(
        "droit_manquant",
        `Votre clé d'API n'a pas la portée ${portee[1]}. Créez une clé avec cette portée : ` +
          "Pathly, Développeur, Clés d'API.",
        403,
      );
    }
    throw new ErreurPathly(
      reponse.status === 404 ? "introuvable" : "api",
      typeof message === "string" ? message : `L'API Pathly a répondu ${reponse.status}.`,
      reponse.status,
    );
  }

  /** Parcourt une liste paginée, dans la limite de `pages` pages ; `coupe` le signale. */
  async lister<T>(
    chemin: string,
    query: Record<string, string | number | undefined> = {},
    options: { pages?: number; arret?: (item: T) => boolean; coupe?: () => void } = {},
  ): Promise<T[]> {
    const items: T[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < (options.pages ?? 5); page++) {
      const r = await this.appeler<{ items: T[]; nextCursor?: string | null }>("GET", chemin, {
        query: { limit: 100, ...query, cursor },
      });
      for (const item of r.items) {
        if (options.arret?.(item)) return items;
        items.push(item);
      }
      if (!r.nextCursor) return items;
      cursor = r.nextCursor;
    }
    options.coupe?.();
    return items;
  }
}
