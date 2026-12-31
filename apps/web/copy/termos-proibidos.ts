// Words a lay person does not know, kept out of every text in copy/ (test/copy-guard.test.ts). Matching ignores case
// and accents. A word may come back only with a reason written next to it here.

export const TERMOS_PROIBIDOS: ReadonlyArray<readonly [termo: string, padrao: RegExp]> = [
  ['PSP', /\bpsp\b/],
  ['conciliação', /\bconcilia/],
  ['idempotência', /\bidempoten/],
  ['ambiente', /\bambiente\b/],
  ['módulo', /\bmodulo\b/],
  ['subconta', /\bsubconta/],
  ['split', /\bsplit\b/],
  ['webhook', /\bwebhook/],
  ['slug', /\bslug\b/],
  ['UF', /\buf\b/],
  ['cotação', /\bcotac(ao|oes)\b/],
  ['trecho', /\btrechos?\b/],
  ['ensaio', /\bensaio\b/],
  ['servidor', /\bservidor\b/],
  ['sessão', /\bsessao\b/],
  ['backend', /\bback-?end\b/],
  ['token', /\btoken\b/],
  // Exceção restrita ao aviso financeiro oficial (copy/comum/servicos-financeiros.ts), exigido na adequação BaaS.
  ['Asaas', /\basaas\b/],
  ['PIN', /\bpin\b/],
  ['CRM (sistema)', /\bno crm\b/],
];

/** Longest sentence a new text may have, in words (plan, section 4: errors in up to 20 words). */
export const MAX_PALAVRAS_POR_FRASE = 20;
