/** Partagé avec l'espace client de Pathly : fonctions pures, sans réseau. */

export const DIAG_LANGS = ["fr", "en", "es", "de", "it", "pt"] as const;
export type DiagLang = (typeof DIAG_LANGS)[number];

export function diagLangOf(value: unknown): DiagLang {
  return (DIAG_LANGS as readonly string[]).includes(value as string) ? (value as DiagLang) : "fr";
}

export type DiagKey =
  | "domain"
  | "certificate"
  | "unreachable"
  | "server"
  | "page_missing"
  | "content_changed"
  | "element_moved"
  | "payment"
  | "slow"
  | "quota"
  | "unknown";

export type DiagAudience = "host" | "agency" | "payment" | "domain" | "none";

export type DiagInput = {
  code: string;
  params?: Record<string, string | number>;
  step?: string | null;
  cible?: CibleEtape | null;
};

export type CibleEtape = { genre: "button" | "link" | "field" | "element"; nom: string };

export type EtapeVisee = {
  op?: string | null;
  selector?: string | null;
  label?: string | null;
  text?: string | null;
  element?: string | null;
  href?: string | null;
};

export function nomLisible(step: Pick<EtapeVisee, "label" | "text" | "selector">): string | null {
  const donne = (step.label || step.text || "").trim();
  if (donne) return donne;
  const sel = (step.selector ?? "").trim();
  const nom =
    /^text=(.+)$/.exec(sel)?.[1] ??
    /:(?:has-text|text|text-is)\((["'])(.+?)\1\)/.exec(sel)?.[2] ??
    /\[(?:aria-label|title|placeholder|alt)[*^$~|]?=(["'])(.+?)\1\]/.exec(sel)?.[2] ??
    /^role=\w+\[name=(["'])(.+?)\1/.exec(sel)?.[2];
  return nom?.replace(/^(["'])(.*)\1$/, "$2").trim() || null;
}

export function etapeJouee(
  steps: unknown,
  rang: number | null | undefined,
  op: string | null | undefined,
): EtapeVisee | null {
  if (!Array.isArray(steps) || typeof rang !== "number") return null;
  const actives = (steps as Array<EtapeVisee & { disabled?: boolean }>).filter(
    (s) => s?.disabled !== true,
  );
  const etape = actives[rang];
  return etape && etape.op === op ? etape : null;
}

const OPS_CIBLE = new Set([
  "click",
  "fill",
  "select",
  "upload",
  "assert_visible",
  "hover",
  "wait_for",
]);

export function cibleDeLEtape(step: EtapeVisee | null | undefined): CibleEtape | null {
  if (!step?.op || !OPS_CIBLE.has(step.op)) return null;
  const nom = nomLisible(step)?.slice(0, 80);
  if (!nom) return null;
  const sel = (step.selector ?? "").trim();
  const genre =
    FIELD_OPS.has(step.op) || step.element === "field" || step.element === "list"
      ? "field"
      : step.element === "button" || /^(?:button\b|role=button\b)|type=["']?submit/.test(sel)
        ? "button"
        : step.element === "link" || step.href || /^(?:a\b|role=link\b)/.test(sel)
          ? "link"
          : "element";
  return { genre, nom };
}

const PAYMENT =
  /paiement|payment|paypal|stripe|mollie|checkout|(par|payer) carte|carte (bancaire|bleue)|credit[-_ ]?card|card[-_ ]?(number|payment)|pago|zahlung|pagamento/i;

export function diagKeyOf(input: DiagInput): DiagKey {
  const status = Number(
    input.params?.status ?? input.params?.httpStatus ?? input.params?.actual ?? 0,
  );
  if (input.code === "quota_exceeded") return "quota";
  if (input.code === "dns_error") return "domain";
  if (input.code === "tls_error") return "certificate";
  if (input.code === "network_error") return "unreachable";
  if (PAYMENT.test(input.step ?? "") && input.code !== "latency_exceeded") return "payment";
  if (input.code === "http_status") {
    if (status === 404 || status === 410) return "page_missing";
    return "server";
  }
  if (
    input.code === "assertion_failed" &&
    input.cible &&
    /^assert_visible\b/.test(input.step ?? "")
  )
    return "element_moved";
  if (input.code === "text_missing" || input.code === "assertion_failed") return "content_changed";
  if (input.code === "selector_not_found" || input.code === "step_failed") return "element_moved";
  if (["latency_exceeded", "worker_timeout", "response_timeout"].includes(input.code))
    return "slow";
  return "unknown";
}

const AUDIENCE: Record<DiagKey, DiagAudience> = {
  domain: "domain",
  certificate: "host",
  unreachable: "host",
  server: "host",
  page_missing: "agency",
  content_changed: "agency",
  element_moved: "agency",
  payment: "payment",
  slow: "host",
  quota: "none",
  unknown: "agency",
};

type Text = { title: string; cause: string; advice: string };

const TEXTS: Record<DiagKey, Record<DiagLang, Text>> = {
  domain: {
    fr: {
      title: "L'adresse du site ne répond plus",
      cause:
        "Le nom du site n'est plus reconnu sur Internet : il a peut-être expiré ou son réglage a changé.",
      advice: "Vérifiez que le nom de domaine est bien payé et à jour chez son vendeur.",
    },
    en: {
      title: "The site address no longer answers",
      cause:
        "The site's name is no longer recognised on the Internet: it may have expired or its setting changed.",
      advice: "Check that the domain name is paid and up to date with its seller.",
    },
    es: {
      title: "La dirección del sitio ya no responde",
      cause:
        "El nombre del sitio ya no se reconoce en Internet: puede haber caducado o haber cambiado su ajuste.",
      advice: "Compruebe que el nombre de dominio está pagado y al día en su proveedor.",
    },
    de: {
      title: "Die Adresse der Website antwortet nicht mehr",
      cause:
        "Der Name der Website wird im Internet nicht mehr erkannt: Er ist vielleicht abgelaufen oder die Einstellung hat sich geändert.",
      advice: "Prüfen Sie, ob der Domainname bei seinem Anbieter bezahlt und aktuell ist.",
    },
    it: {
      title: "L'indirizzo del sito non risponde più",
      cause:
        "Il nome del sito non è più riconosciuto su Internet: potrebbe essere scaduto o la sua impostazione è cambiata.",
      advice: "Verifichi che il nome di dominio sia pagato e aggiornato presso il suo fornitore.",
    },
    pt: {
      title: "O endereço do site já não responde",
      cause:
        "O nome do site já não é reconhecido na Internet: pode ter expirado ou a sua configuração mudou.",
      advice: "Verifique se o nome de domínio está pago e em dia junto do seu fornecedor.",
    },
  },
  certificate: {
    fr: {
      title: "Le cadenas de sécurité du site pose problème",
      cause:
        "Le certificat de sécurité du site est expiré ou mal installé : les navigateurs affichent un avertissement.",
      advice: "Demandez à l'hébergeur de renouveler le certificat.",
    },
    en: {
      title: "The site's security padlock has a problem",
      cause:
        "The site's security certificate has expired or is badly installed: browsers show a warning.",
      advice: "Ask the host to renew the certificate.",
    },
    es: {
      title: "El candado de seguridad del sitio tiene un problema",
      cause:
        "El certificado de seguridad del sitio ha caducado o está mal instalado: los navegadores muestran una advertencia.",
      advice: "Pida al alojamiento que renueve el certificado.",
    },
    de: {
      title: "Das Sicherheitsschloss der Website hat ein Problem",
      cause:
        "Das Sicherheitszertifikat der Website ist abgelaufen oder falsch installiert: Browser zeigen eine Warnung.",
      advice: "Bitten Sie den Hoster, das Zertifikat zu erneuern.",
    },
    it: {
      title: "Il lucchetto di sicurezza del sito ha un problema",
      cause:
        "Il certificato di sicurezza del sito è scaduto o installato male: i browser mostrano un avviso.",
      advice: "Chieda all'hosting di rinnovare il certificato.",
    },
    pt: {
      title: "O cadeado de segurança do site tem um problema",
      cause:
        "O certificado de segurança do site expirou ou está mal instalado: os navegadores mostram um aviso.",
      advice: "Peça à hospedagem que renove o certificado.",
    },
  },
  unreachable: {
    fr: {
      title: "Le site est injoignable",
      cause:
        "Le serveur qui héberge le site ne répond pas : panne chez l'hébergeur ou site arrêté.",
      advice: "Contactez l'hébergeur et demandez s'il y a une panne en cours.",
    },
    en: {
      title: "The site cannot be reached",
      cause:
        "The server hosting the site does not answer: an outage at the host or the site has stopped.",
      advice: "Contact the host and ask whether an outage is under way.",
    },
    es: {
      title: "No se puede acceder al sitio",
      cause: "El servidor que aloja el sitio no responde: avería del alojamiento o sitio detenido.",
      advice: "Contacte con el alojamiento y pregunte si hay una avería en curso.",
    },
    de: {
      title: "Die Website ist nicht erreichbar",
      cause:
        "Der Server, der die Website hostet, antwortet nicht: Ausfall beim Hoster oder Website gestoppt.",
      advice: "Kontaktieren Sie den Hoster und fragen Sie, ob gerade eine Störung vorliegt.",
    },
    it: {
      title: "Il sito non è raggiungibile",
      cause: "Il server che ospita il sito non risponde: guasto presso l'hosting o sito fermo.",
      advice: "Contatti l'hosting e chieda se c'è un guasto in corso.",
    },
    pt: {
      title: "O site está inacessível",
      cause: "O servidor que aloja o site não responde: avaria na hospedagem ou site parado.",
      advice: "Contacte a hospedagem e pergunte se há uma avaria em curso.",
    },
  },
  server: {
    fr: {
      title: "Le site renvoie une erreur",
      cause:
        "Le site répond, mais par une page d'erreur : souvent une mise à jour ou une extension qui a mal tourné.",
      advice: "Si une mise à jour vient d'être faite, demandez de la défaire ou de la corriger.",
    },
    en: {
      title: "The site returns an error",
      cause:
        "The site answers, but with an error page: often an update or a plugin that went wrong.",
      advice: "If an update was just made, ask for it to be undone or fixed.",
    },
    es: {
      title: "El sitio devuelve un error",
      cause:
        "El sitio responde, pero con una página de error: a menudo una actualización o una extensión que salió mal.",
      advice: "Si se acaba de hacer una actualización, pida deshacerla o corregirla.",
    },
    de: {
      title: "Die Website meldet einen Fehler",
      cause:
        "Die Website antwortet, aber mit einer Fehlerseite: oft ein Update oder eine Erweiterung, die schiefgegangen ist.",
      advice:
        "Wurde gerade ein Update eingespielt, bitten Sie darum, es rückgängig zu machen oder zu beheben.",
    },
    it: {
      title: "Il sito restituisce un errore",
      cause:
        "Il sito risponde, ma con una pagina di errore: spesso un aggiornamento o un'estensione andati male.",
      advice: "Se è appena stato fatto un aggiornamento, chieda di annullarlo o correggerlo.",
    },
    pt: {
      title: "O site devolve um erro",
      cause:
        "O site responde, mas com uma página de erro: muitas vezes uma atualização ou uma extensão que correu mal.",
      advice: "Se acabou de ser feita uma atualização, peça para a desfazer ou corrigir.",
    },
  },
  page_missing: {
    fr: {
      title: "Une page a disparu",
      cause: "La page surveillée n'existe plus à cette adresse : elle a été déplacée ou supprimée.",
      advice: "Retrouvez la nouvelle adresse de la page, ou demandez qui l'a retirée.",
    },
    en: {
      title: "A page has disappeared",
      cause: "The watched page no longer exists at this address: it was moved or deleted.",
      advice: "Find the page's new address, or ask who removed it.",
    },
    es: {
      title: "Ha desaparecido una página",
      cause: "La página vigilada ya no existe en esta dirección: se ha movido o eliminado.",
      advice: "Busque la nueva dirección de la página o pregunte quién la retiró.",
    },
    de: {
      title: "Eine Seite ist verschwunden",
      cause:
        "Die überwachte Seite existiert unter dieser Adresse nicht mehr: Sie wurde verschoben oder gelöscht.",
      advice: "Finden Sie die neue Adresse der Seite oder fragen Sie, wer sie entfernt hat.",
    },
    it: {
      title: "Una pagina è scomparsa",
      cause:
        "La pagina sorvegliata non esiste più a questo indirizzo: è stata spostata o eliminata.",
      advice: "Ritrovi il nuovo indirizzo della pagina o chieda chi l'ha tolta.",
    },
    pt: {
      title: "Uma página desapareceu",
      cause: "A página vigiada já não existe neste endereço: foi movida ou eliminada.",
      advice: "Encontre o novo endereço da página ou pergunte quem a retirou.",
    },
  },
  content_changed: {
    fr: {
      title: "Le contenu attendu a changé",
      cause:
        "La page s'affiche, mais ce que Pathly attendait n'y est plus : un texte, un prix ou un bouton a été modifié.",
      advice:
        "Si le changement est voulu, mettez à jour le scénario ; sinon, demandez de rétablir la page.",
    },
    en: {
      title: "The expected content has changed",
      cause:
        "The page shows, but what Pathly expected is no longer there: a text, a price or a button was changed.",
      advice:
        "If the change is intended, update the scenario; otherwise, ask for the page to be restored.",
    },
    es: {
      title: "El contenido esperado ha cambiado",
      cause:
        "La página se muestra, pero lo que Pathly esperaba ya no está: se cambió un texto, un precio o un botón.",
      advice:
        "Si el cambio es voluntario, actualice el escenario; si no, pida que se restablezca la página.",
    },
    de: {
      title: "Der erwartete Inhalt hat sich geändert",
      cause:
        "Die Seite wird angezeigt, aber was Pathly erwartet hat, fehlt: Ein Text, ein Preis oder ein Button wurde geändert.",
      advice:
        "Ist die Änderung gewollt, aktualisieren Sie das Szenario; andernfalls lassen Sie die Seite wiederherstellen.",
    },
    it: {
      title: "Il contenuto atteso è cambiato",
      cause:
        "La pagina si vede, ma ciò che Pathly si aspettava non c'è più: un testo, un prezzo o un pulsante è stato modificato.",
      advice:
        "Se la modifica è voluta, aggiorni lo scenario; altrimenti chieda di ripristinare la pagina.",
    },
    pt: {
      title: "O conteúdo esperado mudou",
      cause:
        "A página aparece, mas o que o Pathly esperava já não está lá: um texto, um preço ou um botão foi alterado.",
      advice:
        "Se a mudança é intencional, atualize o cenário; senão, peça para restaurar a página.",
    },
  },
  element_moved: {
    fr: {
      title: "Un bouton ou un champ ne se trouve plus",
      cause:
        "Un élément de la page a changé de place ou de nom, souvent après une mise à jour du thème ou d'une extension.",
      advice:
        "Demandez à la personne qui gère le site de rétablir cet élément. Si le changement est voulu, mettez à jour le scénario.",
    },
    en: {
      title: "A button or a field can no longer be found",
      cause: "An element of the page moved or was renamed, often after a theme or plugin update.",
      advice:
        "Ask whoever runs the site to restore this element. If the change is intended, update the scenario.",
    },
    es: {
      title: "Ya no se encuentra un botón o un campo",
      cause:
        "Un elemento de la página ha cambiado de sitio o de nombre, a menudo tras una actualización del tema o de una extensión.",
      advice:
        "Pida a quien gestiona el sitio que restablezca este elemento. Si el cambio es voluntario, actualice el escenario.",
    },
    de: {
      title: "Ein Button oder ein Feld wird nicht mehr gefunden",
      cause:
        "Ein Element der Seite hat Platz oder Namen gewechselt, oft nach einem Update von Theme oder Erweiterung.",
      advice:
        "Bitten Sie die Betreuer der Website, dieses Element wiederherzustellen. Ist die Änderung gewollt, aktualisieren Sie das Szenario.",
    },
    it: {
      title: "Un pulsante o un campo non si trova più",
      cause:
        "Un elemento della pagina ha cambiato posto o nome, spesso dopo un aggiornamento del tema o di un'estensione.",
      advice:
        "Chieda a chi gestisce il sito di ripristinare questo elemento. Se la modifica è voluta, aggiorni lo scenario.",
    },
    pt: {
      title: "Um botão ou um campo já não se encontra",
      cause:
        "Um elemento da página mudou de sítio ou de nome, muitas vezes após uma atualização do tema ou de uma extensão.",
      advice:
        "Peça a quem gere o site que reponha este elemento. Se a mudança é intencional, atualize o cenário.",
    },
  },
  payment: {
    fr: {
      title: "Le paiement ne se termine plus",
      cause:
        "Le scénario s'arrête à l'étape de paiement : le prestataire de paiement ou son branchement sur le site a un problème.",
      advice:
        "Vérifiez l'état du prestataire de paiement et prévenez-le avec le message ci-dessous.",
    },
    en: {
      title: "Payment no longer completes",
      cause:
        "The scenario stops at the payment step: the payment provider or its connection to the site has a problem.",
      advice: "Check the payment provider's status and alert it with the message below.",
    },
    es: {
      title: "El pago ya no se completa",
      cause:
        "El escenario se detiene en el paso de pago: el proveedor de pagos o su conexión con el sitio tiene un problema.",
      advice: "Compruebe el estado del proveedor de pagos y avíselo con el mensaje de abajo.",
    },
    de: {
      title: "Die Zahlung wird nicht mehr abgeschlossen",
      cause:
        "Das Szenario bricht beim Zahlungsschritt ab: Der Zahlungsanbieter oder seine Anbindung an die Website hat ein Problem.",
      advice:
        "Prüfen Sie den Status des Zahlungsanbieters und informieren Sie ihn mit der Nachricht unten.",
    },
    it: {
      title: "Il pagamento non si completa più",
      cause:
        "Lo scenario si ferma al passaggio del pagamento: il fornitore di pagamenti o il suo collegamento al sito ha un problema.",
      advice:
        "Verifichi lo stato del fornitore di pagamenti e lo avvisi con il messaggio qui sotto.",
    },
    pt: {
      title: "O pagamento já não se conclui",
      cause:
        "O cenário pára no passo do pagamento: o prestador de pagamentos ou a sua ligação ao site tem um problema.",
      advice: "Verifique o estado do prestador de pagamentos e avise-o com a mensagem abaixo.",
    },
  },
  slow: {
    fr: {
      title: "Le site est devenu très lent",
      cause: "Le site répond, mais trop lentement : vos visiteurs risquent de partir avant la fin.",
      advice: "Demandez à l'hébergeur si le serveur est surchargé.",
    },
    en: {
      title: "The site has become very slow",
      cause: "The site answers, but too slowly: your visitors may leave before it ends.",
      advice: "Ask the host whether the server is overloaded.",
    },
    es: {
      title: "El sitio se ha vuelto muy lento",
      cause:
        "El sitio responde, pero demasiado despacio: sus visitantes pueden irse antes del final.",
      advice: "Pregunte al alojamiento si el servidor está sobrecargado.",
    },
    de: {
      title: "Die Website ist sehr langsam geworden",
      cause: "Die Website antwortet, aber zu langsam: Ihre Besucher könnten vorher gehen.",
      advice: "Fragen Sie den Hoster, ob der Server überlastet ist.",
    },
    it: {
      title: "Il sito è diventato molto lento",
      cause:
        "Il sito risponde, ma troppo lentamente: i visitatori potrebbero andarsene prima della fine.",
      advice: "Chieda all'hosting se il server è sovraccarico.",
    },
    pt: {
      title: "O site ficou muito lento",
      cause: "O site responde, mas demasiado devagar: os visitantes podem sair antes do fim.",
      advice: "Pergunte à hospedagem se o servidor está sobrecarregado.",
    },
  },
  quota: {
    fr: {
      title: "Le contrôle s'est arrêté, pas votre site",
      cause: "Ce scénario n'a pas de place payée : ce n'est pas une panne de votre site.",
      advice: "Ajoutez une place pour ce scénario sur la page Votre offre.",
    },
    en: {
      title: "The check stopped, not your site",
      cause: "This scenario has no paid slot: this is not an outage of your site.",
      advice: "Add a slot for this scenario on the Your plan page.",
    },
    es: {
      title: "Se detuvo el control, no su sitio",
      cause: "Este escenario no tiene plaza pagada: no es una avería de su sitio.",
      advice: "Añada una plaza para este escenario en la página Su plan.",
    },
    de: {
      title: "Die Prüfung wurde gestoppt, nicht Ihre Website",
      cause: "Dieses Szenario hat keinen bezahlten Platz: Das ist keine Störung Ihrer Website.",
      advice: "Fügen Sie auf der Seite Ihr Plan einen Platz für dieses Szenario hinzu.",
    },
    it: {
      title: "Il controllo si è fermato, non il suo sito",
      cause: "Questo scenario non ha un posto pagato: non è un guasto del suo sito.",
      advice: "Aggiunga un posto per questo scenario nella pagina Il suo piano.",
    },
    pt: {
      title: "A verificação parou, não o seu site",
      cause: "Este cenário não tem vaga paga: não é uma falha do seu site.",
      advice: "Adicione uma vaga para este cenário na página Seu plano.",
    },
  },
  unknown: {
    fr: {
      title: "Le scénario ne passe plus",
      cause: "Pathly constate que le scénario échoue, sans pouvoir dire pourquoi avec certitude.",
      advice:
        "Prévenez la personne qui gère le site et demandez-lui de refaire le scénario à la main.",
    },
    en: {
      title: "The scenario no longer works",
      cause: "Pathly sees that the scenario fails, without being able to say why with certainty.",
      advice: "Tell whoever runs the site and ask them to go through the scenario by hand.",
    },
    es: {
      title: "El escenario ya no funciona",
      cause: "Pathly comprueba que el escenario falla, sin poder decir con certeza por qué.",
      advice: "Avise a quien gestiona el sitio y pídale que rehaga el escenario a mano.",
    },
    de: {
      title: "Das Szenario funktioniert nicht mehr",
      cause:
        "Pathly stellt fest, dass das Szenario scheitert, kann aber nicht sicher sagen, warum.",
      advice:
        "Informieren Sie die Betreuer der Website und bitten Sie sie, das Szenario von Hand durchzugehen.",
    },
    it: {
      title: "Lo scenario non funziona più",
      cause: "Pathly rileva che lo scenario fallisce, senza poter dire con certezza perché.",
      advice: "Avvisi chi gestisce il sito e gli chieda di rifare lo scenario a mano.",
    },
    pt: {
      title: "O cenário já não funciona",
      cause: "O Pathly verifica que o cenário falha, sem poder dizer com certeza porquê.",
      advice: "Avise quem gere o site e peça-lhe que refaça o cenário à mão.",
    },
  },
};

export type BrokenKey =
  | Exclude<DiagKey, "quota" | "unknown" | "element_moved">
  | "button"
  | "field"
  | "element"
  | "step"
  | "unknown";

export const BROKEN_WORDS: Record<DiagLang, Record<BrokenKey, string>> = {
  fr: {
    domain: "l’adresse du site ne répond plus",
    certificate: "l’accès sécurisé au site ne marche plus",
    unreachable: "le site ne répond plus",
    server: "le site affiche une erreur",
    page_missing: "une page a disparu",
    content_changed: "le contenu attendu n’est plus là",
    payment: "le paiement ne se termine plus",
    slow: "le site est trop lent",
    button: "un bouton a disparu",
    field: "un champ a disparu",
    element: "un élément a disparu",
    step: "une étape échoue",
    unknown: "le scénario échoue",
  },
  en: {
    domain: "the site address no longer answers",
    certificate: "secure access to the site no longer works",
    unreachable: "the site no longer answers",
    server: "the site shows an error",
    page_missing: "a page has disappeared",
    content_changed: "the expected content is gone",
    payment: "payment no longer completes",
    slow: "the site is too slow",
    button: "a button has disappeared",
    field: "a field has disappeared",
    element: "an element has disappeared",
    step: "a step fails",
    unknown: "the scenario fails",
  },
  es: {
    domain: "la dirección del sitio ya no responde",
    certificate: "el acceso seguro al sitio ya no funciona",
    unreachable: "el sitio ya no responde",
    server: "el sitio muestra un error",
    page_missing: "ha desaparecido una página",
    content_changed: "el contenido esperado ya no está",
    payment: "el pago ya no se completa",
    slow: "el sitio es demasiado lento",
    button: "ha desaparecido un botón",
    field: "ha desaparecido un campo",
    element: "ha desaparecido un elemento",
    step: "un paso falla",
    unknown: "el escenario falla",
  },
  de: {
    domain: "die Adresse der Website antwortet nicht mehr",
    certificate: "der sichere Zugang zur Website geht nicht mehr",
    unreachable: "die Website antwortet nicht mehr",
    server: "die Website zeigt einen Fehler",
    page_missing: "eine Seite ist verschwunden",
    content_changed: "der erwartete Inhalt fehlt",
    payment: "die Zahlung wird nicht mehr abgeschlossen",
    slow: "die Website ist zu langsam",
    button: "ein Button ist verschwunden",
    field: "ein Feld ist verschwunden",
    element: "ein Element ist verschwunden",
    step: "ein Schritt schlägt fehl",
    unknown: "das Szenario schlägt fehl",
  },
  it: {
    domain: "l’indirizzo del sito non risponde più",
    certificate: "l’accesso sicuro al sito non funziona più",
    unreachable: "il sito non risponde più",
    server: "il sito mostra un errore",
    page_missing: "una pagina è scomparsa",
    content_changed: "il contenuto atteso non c’è più",
    payment: "il pagamento non si completa più",
    slow: "il sito è troppo lento",
    button: "un pulsante è scomparso",
    field: "un campo è scomparso",
    element: "un elemento è scomparso",
    step: "un passaggio non riesce",
    unknown: "lo scenario fallisce",
  },
  pt: {
    domain: "o endereço do site não responde mais",
    certificate: "o acesso seguro ao site não funciona mais",
    unreachable: "o site não responde mais",
    server: "o site mostra um erro",
    page_missing: "uma página desapareceu",
    content_changed: "o conteúdo esperado não está mais lá",
    payment: "o pagamento não é mais concluído",
    slow: "o site está lento demais",
    button: "um botão desapareceu",
    field: "um campo desapareceu",
    element: "um elemento desapareceu",
    step: "uma etapa falha",
    unknown: "o cenário falha",
  },
};

const FIELD_OPS = new Set(["fill", "select", "upload"]);

export function brokenKeyOf(input: DiagInput): BrokenKey {
  const key = diagKeyOf(input);
  if (key === "quota" || key === "unknown") return "unknown";
  if (key !== "element_moved") return key;
  if (input.code !== "selector_not_found" && input.code !== "assertion_failed") return "step";
  const op = /^\w+/.exec(input.step ?? "")?.[0] ?? "";
  if (op === "click") return "button";
  return FIELD_OPS.has(op) ? "field" : "element";
}

export type Diagnosis = {
  key: DiagKey;
  audience: DiagAudience;
  title: string;
  cause: string;
  advice: string;
  what: string;
  certain: false;
};

const NAMED_WORDS: Record<DiagLang, Record<CibleEtape["genre"], string>> = {
  fr: {
    button: "le bouton « {nom} » a disparu",
    link: "le lien « {nom} » a disparu",
    field: "le champ « {nom} » a disparu",
    element: "« {nom} » a disparu",
  },
  en: {
    button: "the “{nom}” button has disappeared",
    link: "the “{nom}” link has disappeared",
    field: "the “{nom}” field has disappeared",
    element: "“{nom}” has disappeared",
  },
  es: {
    button: "ha desaparecido el botón «{nom}»",
    link: "ha desaparecido el enlace «{nom}»",
    field: "ha desaparecido el campo «{nom}»",
    element: "ha desaparecido «{nom}»",
  },
  de: {
    button: "der Button „{nom}“ ist verschwunden",
    link: "der Link „{nom}“ ist verschwunden",
    field: "das Feld „{nom}“ ist verschwunden",
    element: "„{nom}“ ist verschwunden",
  },
  it: {
    button: "il pulsante «{nom}» è scomparso",
    link: "il link «{nom}» è scomparso",
    field: "il campo «{nom}» è scomparso",
    element: "«{nom}» è scomparso",
  },
  pt: {
    button: "o botão “{nom}” desapareceu",
    link: "o link “{nom}” desapareceu",
    field: "o campo “{nom}” desapareceu",
    element: "“{nom}” desapareceu",
  },
};

export function diagnose(input: DiagInput, lang: DiagLang): Diagnosis {
  const key = diagKeyOf(input);
  const t = TEXTS[key][lang];
  const casse = brokenKeyOf(input);
  const nomme =
    input.cible && (casse === "button" || casse === "field" || casse === "element")
      ? NAMED_WORDS[lang][input.cible.genre].replace("{nom}", () => input.cible!.nom)
      : null;
  return {
    key,
    audience: AUDIENCE[key],
    ...t,
    ...(nomme ? { title: nomme.charAt(0).toLocaleUpperCase(lang) + nomme.slice(1) } : {}),
    what: nomme ?? BROKEN_WORDS[lang][casse],
    certain: false,
  };
}

export type ProviderMessageInput = {
  diagnosis: Diagnosis;
  site: string;
  since: string;
  lang: DiagLang;
  timeZone?: string | null;
  captureUrl?: string | null;
};

const MSG: Record<
  DiagLang,
  {
    subject: string;
    hello: string;
    body: string;
    when: string;
    shot: string;
    ask: string;
    bye: string;
  }
> = {
  fr: {
    subject: "Problème constaté sur {site}",
    hello: "Bonjour,",
    body: "Notre surveillance automatique constate un problème sur {site} : {what}.",
    when: "Constaté depuis le {since}.",
    shot: "Capture d'écran : {url}",
    ask: "Pouvez-vous regarder et me dire ce qui s'est passé et quand ce sera rétabli ?",
    bye: "Merci d'avance.",
  },
  en: {
    subject: "Problem found on {site}",
    hello: "Hello,",
    body: "Our automatic check found a problem on {site}: {what}.",
    when: "Seen since {since}.",
    shot: "Screenshot: {url}",
    ask: "Could you take a look and tell me what happened and when it will be fixed?",
    bye: "Thank you in advance.",
  },
  es: {
    subject: "Problema detectado en {site}",
    hello: "Buenos días,",
    body: "Nuestra vigilancia automática detecta un problema en {site}: {what}.",
    when: "Detectado desde el {since}.",
    shot: "Captura de pantalla: {url}",
    ask: "¿Puede revisarlo y decirme qué ha pasado y cuándo se restablecerá?",
    bye: "Gracias de antemano.",
  },
  de: {
    subject: "Problem auf {site} festgestellt",
    hello: "Guten Tag,",
    body: "Unsere automatische Prüfung stellt ein Problem auf {site} fest: {what}.",
    when: "Festgestellt seit {since}.",
    shot: "Bildschirmfoto: {url}",
    ask: "Können Sie nachsehen und mir sagen, was passiert ist und wann es behoben wird?",
    bye: "Vielen Dank im Voraus.",
  },
  it: {
    subject: "Problema rilevato su {site}",
    hello: "Buongiorno,",
    body: "La nostra sorveglianza automatica rileva un problema su {site}: {what}.",
    when: "Rilevato da {since}.",
    shot: "Schermata: {url}",
    ask: "Può controllare e dirmi cos'è successo e quando sarà risolto?",
    bye: "Grazie in anticipo.",
  },
  pt: {
    subject: "Problema detetado em {site}",
    hello: "Bom dia,",
    body: "A nossa vigilância automática deteta um problema em {site}: {what}.",
    when: "Detetado desde {since}.",
    shot: "Captura de ecrã: {url}",
    ask: "Pode verificar e dizer-me o que aconteceu e quando ficará resolvido?",
    bye: "Obrigado desde já.",
  },
};

const fill = (s: string, v: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => v[k]!);

export const DEFAULT_TIME_ZONE = "Europe/Paris";

const LOCALE_TAG: Record<DiagLang, string> = {
  fr: "fr-FR",
  en: "en-GB",
  es: "es-ES",
  de: "de-DE",
  it: "it-IT",
  pt: "pt-BR",
};

const SINCE: Record<DiagLang, (jour: string, h: number, m: string) => string> = {
  fr: (jour, h, m) => `${jour} à ${h} h ${m}`,
  en: (jour, h, m) => `${jour} at ${h}:${m}`,
  es: (jour, h, m) => `${jour.replace(",", "")} a ${h === 1 ? "la" : "las"} ${h}:${m}`,
  de: (jour, h, m) => `${jour}, ${h}:${m} Uhr`,
  it: (jour, h, m) => `${jour} alle ore ${h}:${m}`,
  pt: (jour, h, m) => `${jour}, às ${h}h${m}`,
};

function partsIn(d: Date, lang: DiagLang, timeZone: string) {
  const at = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LOCALE_TAG[lang], { timeZone, ...o });
  const jour = at({ weekday: "long", day: "numeric", month: "long" }).format(d);
  const parts = at({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return { jour, h: Number(get("hour")), m: get("minute") };
}

export function sinceLabel(iso: string, lang: DiagLang, timeZone?: string | null): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  let p: ReturnType<typeof partsIn>;
  try {
    p = partsIn(d, lang, timeZone || DEFAULT_TIME_ZONE);
  } catch {
    p = partsIn(d, lang, DEFAULT_TIME_ZONE);
  }
  return SINCE[lang](p.jour, p.h, p.m);
}

export function siteLabel(site: string): string {
  return /^https?:\/\//i.test(site) && URL.canParse(site) ? new URL(site).host : site;
}

export function providerMessage(input: ProviderMessageInput): { subject: string; body: string } {
  const m = MSG[input.lang];
  const v = {
    site: siteLabel(input.site),
    what: input.diagnosis.what,
    since: sinceLabel(input.since, input.lang, input.timeZone),
    url: input.captureUrl ?? "",
  };
  const lines = [m.hello, "", fill(m.body, v), fill(m.when, v)];
  if (input.captureUrl) lines.push(fill(m.shot, v));
  lines.push("", m.ask, "", m.bye);
  return { subject: fill(m.subject, v), body: lines.join("\n") };
}
