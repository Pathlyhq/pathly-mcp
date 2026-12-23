/** Partagé avec l'espace client de Pathly : fonctions pures, sans réseau. */
type TimeoutPhase = "connect" | "firstByte" | "body";
type StepResult = {
  op: string;
  ok: boolean;
  detail?: string;
  durationMs?: number;
  failedHere?: boolean;
};

export const FAILURE_CODES = [
  "latency_exceeded",
  "worker_timeout",
  "quota_exceeded",
  "site_refused",
  "pathly_network",
  "http_status",
  "text_missing",
  "dns_error",
  "tls_error",
  "network_error",
  "response_timeout",
  "selector_not_found",
  "assertion_failed",
  "step_failed",
  "unknown",
] as const;

export const SITE_REFUSE = "Visite de Pathly refusée par le site";

export const RESEAU_COUPE = "Non vérifié, réseau injoignable depuis Pathly";

export type FailureCode = (typeof FAILURE_CODES)[number];

export type FailureParams = Record<string, string | number>;

export type FailureCause = { code: FailureCode; params: FailureParams };

export type FailureInput = {
  status: string;
  message?: string | null;
  steps?: Pick<StepResult, "op" | "ok" | "detail" | "durationMs" | "failedHere">[] | null;
  stoppedByQuota?: boolean;
};

export function isFailureCode(value: unknown): value is FailureCode {
  return typeof value === "string" && (FAILURE_CODES as readonly string[]).includes(value);
}

const DNS = /enotfound|getaddrinfo|eai_again|err_name_not_resolved|name not resolved|nxdomain/i;
const TLS = /certificate|cert_|err_cert|ssl|tls|self[- ]signed|unable to verify|unable_to_verify/i;
const NETWORK =
  /fetch failed|econnrefused|econnreset|ehostunreach|enetunreach|socket hang up|err_connection|err_internet_disconnected|err_address_unreachable|err_empty_response|network ?error|other side closed/i;
const TIMEOUT = /aborted due to timeout|operation was aborted|timed out|etimedout|timeout/i;
const SELECTOR =
  /waiting for (locator|selector|getby)|locator\.|strict mode violation|not visible|not attached|introuvable|not found|no element/i;

const PHASE_TEXT: Record<TimeoutPhase, string> = {
  connect: "pendant la connexion",
  firstByte: "avant le premier octet",
  body: "pendant la lecture de la réponse",
};

export function timeoutPhaseMessage(phase: TimeoutPhase, limitMs: number): string {
  return `Délai de ${Math.round(limitMs)} ms dépassé ${PHASE_TEXT[phase]}`;
}

const PHASE_RE =
  /D[ée]lai de (\d+) ms d[ée]pass[ée] (pendant la connexion|avant le premier octet|pendant la lecture de la r[ée]ponse)/i;

function timeoutPhaseOf(text: string): FailureParams | null {
  const m = PHASE_RE.exec(text);
  if (!m) return null;
  const words = m[2]!.toLowerCase();
  const phase: TimeoutPhase = words.endsWith("connexion")
    ? "connect"
    : words.endsWith("octet")
      ? "firstByte"
      : "body";
  return { phase, limitMs: int(m[1]!) };
}

function int(raw: string): number {
  return Number.parseInt(raw, 10);
}

function slowestStep(steps: FailureInput["steps"]): FailureParams {
  let best = -1;
  let bestMs = -1;
  (steps ?? []).forEach((s, i) => {
    const ms = Number(s.durationMs);
    if (Number.isFinite(ms) && ms > bestMs) {
      best = i;
      bestMs = ms;
    }
  });
  if (best < 0) return {};
  return { slowestIndex: best, slowestOp: steps![best]!.op, slowestMs: Math.round(bestMs) };
}

function failedStep(steps: FailureInput["steps"]): { index: number; op: string } | null {
  const list = steps ?? [];
  let index = list.findIndex((s) => s.failedHere);
  if (index < 0) index = list.map((s) => s.ok).lastIndexOf(false);
  if (index < 0) return null;
  return { index, op: list[index]!.op };
}

function systemCause(text: string): FailureCode | null {
  if (DNS.test(text)) return "dns_error";
  if (TLS.test(text)) return "tls_error";
  if (NETWORK.test(text)) return "network_error";
  if (TIMEOUT.test(text)) return "response_timeout";
  return null;
}

export function classifyFailure(input: FailureInput): FailureCause | null {
  if (input.status !== "fail" && input.status !== "error") return null;
  const message = String(input.message ?? "");
  const steps = input.steps ?? null;

  if (message.startsWith(RESEAU_COUPE)) return { code: "pathly_network", params: {} };

  const quota = /Quota d.ex[ée]cutions d[ée]pass[ée]/i.test(message);
  if (input.stoppedByQuota || quota) {
    const included = /\((\d+) ex[ée]cutions/i.exec(message);
    return { code: "quota_exceeded", params: included ? { included: int(included[1]!) } : {} };
  }

  if (message.startsWith(SITE_REFUSE)) return { code: "site_refused", params: {} };

  const worker = /Timeout worker (\d+)\s*ms/i.exec(message);
  if (worker) return { code: "worker_timeout", params: { limitMs: int(worker[1]!) } };

  const latency = /(Temps total|Latence)\s+(\d+)\s*ms\s*>\s*(\d+)\s*ms/i.exec(message);
  if (latency) {
    return {
      code: "latency_exceeded",
      params: {
        actualMs: int(latency[2]!),
        limitMs: int(latency[3]!),
        ...(/^temps/i.test(latency[1]!) ? slowestStep(steps) : {}),
      },
    };
  }

  const status = /(?:Statut|→)\s*(\d{3}), attendu (\d{3})/i.exec(message);
  if (status) {
    return { code: "http_status", params: { actual: int(status[1]!), expected: int(status[2]!) } };
  }

  const missing = "texte attendu introuvable";
  const at = message.toLowerCase().indexOf(missing);
  if (at >= 0) {
    const rest = message.slice(at + missing.length);
    const expected = rest.startsWith(":") ? rest.slice(1).trim().slice(0, 120) : "";
    return { code: "text_missing", params: expected ? { text: expected } : {} };
  }

  const step = /^[ÉE]tape (\d+)\/(\d+)[^—]*—\s*(.*)$/s.exec(message);
  const broken = failedStep(steps);
  if (step || (broken && steps?.some((s) => s.failedHere))) {
    const index = step ? int(step[1]!) - 1 : broken!.index;
    const op = broken?.op ?? "";
    const params: FailureParams = { step: index + 1, op };
    if (step) params.total = int(step[2]!);
    const error = step ? step[3]! : message;
    const phased = timeoutPhaseOf(error);
    if (phased) return { code: "response_timeout", params: { ...params, ...phased } };
    const sys = systemCause(error);
    if (sys && (sys !== "response_timeout" || op === "goto")) return { code: sys, params };
    if (op.startsWith("assert") || op.startsWith("http:")) {
      if (op.startsWith("http:") && sys) return { code: sys, params };
      return { code: "assertion_failed", params };
    }
    if (SELECTOR.test(error)) return { code: "selector_not_found", params };
    return { code: "step_failed", params };
  }

  if (/^(Header |JSON |GraphQL|Réponse (GraphQL )?non-JSON)/i.test(message)) {
    return { code: "assertion_failed", params: {} };
  }

  const phased = timeoutPhaseOf(message);
  if (phased) return { code: "response_timeout", params: phased };

  const sys = systemCause(message);
  if (sys) return { code: sys, params: {} };

  return { code: "unknown", params: {} };
}

export function failureCauseOf(
  run: FailureInput & { failure_code?: string | null; failure_params?: unknown },
): FailureCause | null {
  if (run.status !== "fail" && run.status !== "error") return null;
  if (isFailureCode(run.failure_code)) {
    const params =
      run.failure_params && typeof run.failure_params === "object"
        ? (run.failure_params as FailureParams)
        : {};
    return { code: run.failure_code, params };
  }
  return classifyFailure(run);
}
