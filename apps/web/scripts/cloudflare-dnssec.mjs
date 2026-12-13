// Read or turn on DNSSEC for the Work Easy zone in Cloudflare.
// It never deletes, disables or edits a DNS record. Turning DNSSEC on in the zone is
// harmless while the parent zone (.br) has no DS record: Cloudflare keeps the status
// "pending" and resolvers keep resolving without validation. Only the DS record that
// the owner enters at registro.br activates the chain of trust.
import { pathToFileURL } from 'node:url';

export const ZONE = 'workeasy.ia.br';
const API = 'https://api.cloudflare.com/client/v4';
const DOH = 'https://cloudflare-dns.com/dns-query';
const DS_TYPE = 43;

const required = (env) => {
  const account = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = env.CLOUDFLARE_API_TOKEN?.trim();
  if (!/^[a-f0-9]{32}$/.test(account ?? '') || !token) {
    throw new Error('Configure CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN no ambiente production.');
  }
  return { account, token };
};

/** The DS fields as registro.br asks for them; only public key material. */
export function dsFields(dnssec) {
  const keyTag = Number(dnssec?.key_tag);
  const algorithm = Number(dnssec?.algorithm);
  const digestType = Number(dnssec?.digest_type);
  const digest = String(dnssec?.digest ?? '').trim().toUpperCase();
  if (!Number.isInteger(keyTag) || keyTag < 0 || keyTag > 65535 ||
      !Number.isInteger(algorithm) || algorithm < 1 || algorithm > 255 ||
      !Number.isInteger(digestType) || digestType < 1 || digestType > 255 ||
      !/^[A-F0-9]{40,128}$/.test(digest)) {
    return null;
  }
  return { keyTag, algorithm, digestType, digest, record: `${ZONE}. 3600 IN DS ${keyTag} ${algorithm} ${digestType} ${digest}` };
}

/** DS records that the parent publishes, read from a public validating resolver. */
export async function publishedDs({ request = fetch } = {}) {
  let response;
  try {
    response = await request(`${DOH}?name=${ZONE}&type=DS`, {
      headers: { Accept: 'application/dns-json' },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('Falha de rede na consulta pública do DS.');
  }
  if (!response.ok) throw new Error(`O resolvedor público recusou a consulta do DS (HTTP ${response.status}).`);
  const data = await response.json().catch(() => null);
  if (!data || typeof data.Status !== 'number') throw new Error('Resposta inválida na consulta pública do DS.');
  // Only NOERROR (0) proves what the parent publishes; SERVFAIL and the rest are failed lookups, not "no DS".
  if (data.Status !== 0) throw new Error(`A consulta pública do DS falhou (código DNS ${data.Status}).`);
  const answers = Array.isArray(data.Answer) ? data.Answer : [];
  return {
    validated: data.AD === true,
    records: answers.filter(answer => answer.type === DS_TYPE)
      .map(answer => String(answer.data ?? '').trim().toUpperCase().replace(/\s+/g, ' ')),
  };
}

export async function reconcileDnssec(env, { enable = false, request = fetch } = {}) {
  const { account, token } = required(env);
  const call = async (path, description, method = 'GET', body) => {
    let response;
    try {
      response = await request(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      // Never print transport errors, headers or the token.
      throw new Error(`Falha de rede durante ${description}.`);
    }
    if (response.status === 403) {
      throw new Error(`Cloudflare recusou ${description} (HTTP 403). O token precisa da permissão de zona "DNS: Edit" ou "Zone Settings: Edit" para ${ZONE}.`);
    }
    if (!response.ok) throw new Error(`Cloudflare recusou ${description} (HTTP ${response.status}).`);
    const data = await response.json().catch(() => null);
    if (!data || data.success !== true || data.result === undefined || data.result === null) {
      throw new Error(`Cloudflare não confirmou ${description}.`);
    }
    return data.result;
  };

  const zoneQuery = new URLSearchParams({ name: ZONE, 'account.id': account });
  const zones = await call(`/zones?${zoneQuery}`, 'a consulta da zona DNS');
  if (!Array.isArray(zones) || zones.length !== 1 || zones[0].name !== ZONE ||
      zones[0].account?.id !== account || zones[0].status !== 'active' ||
      !/^[a-f0-9]{32}$/.test(zones[0].id ?? '')) {
    throw new Error('A zona DNS ativa do domínio não foi encontrada nesta conta. Verifique o escopo do token.');
  }
  const path = `/zones/${zones[0].id}/dnssec`;
  let dnssec = await call(path, 'a consulta do DNSSEC');
  const before = String(dnssec.status ?? '');
  if (!['active', 'pending', 'disabled', 'pending-disabled', 'error'].includes(before)) {
    throw new Error('O estado do DNSSEC retornado pela Cloudflare é desconhecido; nada foi alterado.');
  }
  if (before === 'pending-disabled') {
    throw new Error('O DNSSEC está sendo desligado na Cloudflare; revise o painel antes de repetir.');
  }
  let changed = false;
  if (enable && before === 'disabled') {
    dnssec = await call(path, 'a ativação do DNSSEC', 'PATCH', { status: 'active' });
    if (!['active', 'pending'].includes(dnssec.status)) {
      throw new Error('A ativação não retornou o estado esperado. Consulte o DNSSEC antes de repetir.');
    }
    changed = true;
  }
  const ds = ['active', 'pending'].includes(dnssec.status) ? dsFields(dnssec) : null;
  if (['active', 'pending'].includes(dnssec.status) && !ds) {
    throw new Error('A Cloudflare não devolveu um registro DS válido.');
  }
  const parent = await publishedDs({ request });
  const parentMatches = Boolean(ds) && parent.records.some(record => record === `${ds.keyTag} ${ds.algorithm} ${ds.digestType} ${ds.digest}`);
  let next;
  if (!ds) next = 'Execute em modo enable para ligar o DNSSEC na zona.';
  else if (parent.records.length > 0 && !parentMatches) next = 'O .br publica um DS diferente do da Cloudflare. Substitua-o no registro.br pelos valores abaixo, antes que resolvedores parem de responder.';
  else if (!parentMatches) next = 'Cadastre no registro.br, em DNSSEC do domínio, o DS abaixo (Key Tag, Algoritmo, Tipo de digest e Digest).';
  else next = 'Cadeia de confiança completa: o .br publica o DS da Cloudflare.';
  return {
    mode: enable ? 'enable' : 'check',
    zone: ZONE,
    statusBefore: before,
    status: dnssec.status,
    changed,
    ds,
    parentDs: parent.records,
    parentMatches,
    resolverValidated: parent.validated,
    next,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [action, ...extra] = process.argv.slice(2);
    if (!['check', 'enable'].includes(action) || extra.length) throw new Error('Use check ou enable.');
    const result = await reconcileDnssec(process.env, { enable: action === 'enable' });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
