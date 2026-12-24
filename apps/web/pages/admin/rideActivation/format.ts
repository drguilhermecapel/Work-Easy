import { whenSP } from '../../../components/mobility/modes/modeState';
import { proximidade } from '../../../copy/admin/proximidade';
import { sinais } from '../../../copy/admin/sinais';
import { tarifas } from '../../../copy/admin/tarifas';
import { formatCents } from '../../../lib/money';

// Labels and values of the live records, as the release console shows them.

const LABELS: Record<string, string> = {
  area: 'Área',
  legal_ref: 'Referência jurídica',
  privacy_ref: 'Referência de privacidade',
  ops_ref: 'Referência da operação',
  until_at: 'Validade',
  quote_enabled: 'Cotação',
  dispatch_enabled: 'Despacho',
  monetization_enabled: 'Cobrança',
  module_enabled: 'Módulo',
  release_ref: 'Referência do ato',
  release_until: 'Validade do ato',
  market: 'Praça',
  modality: 'Modalidade',
  label: 'Nome',
  operational: 'Fluxo operacional',
  status: 'Situação',
  authorization_ref: 'Referência da autorização',
  valid_until: 'Validade',
  open_from: 'Abre às',
  open_until: 'Fecha às',
  roles: 'Quem usa',
  // Seguro do corredor e plantão (20261128100702)
  origin: 'Origem',
  destination: 'Destino',
  from: 'Início',
  until: 'Fim',
  insurer: 'Seguradora',
  coverage: 'Coberturas',
  exclusions: 'Exclusões',
  territory: 'Território',
  claim_channel: 'Canal de sinistro',
  approval_ref: 'Referência da aprovação',
  reply_minutes: 'Prazo de resposta (min)',
  emergency_number: 'Número de emergência',
  id: 'Escala',
  pilot: 'Piloto',
  lead_id: 'Titular (id)',
  lead_name: 'Titular',
  backup_id: 'Suplente (id)',
  backup_name: 'Suplente',
  channel: 'Canal',
  address: 'Endereço do canal',
  team: 'Equipe',
  verified_ref: 'Teste do canal',
  // PSP e meios de pagamento (20261128100703)
  scope: 'Escopo',
  enabled: 'Liberação',
  evidence_ref: 'Referência da evidência',
  contract_ref: 'Referência do contrato',
  platform_wallet: 'Carteira da plataforma',
  method: 'Meio',
  valid_from: 'Início',
  active: 'Em vigor',
  switch: 'Chave desligada',
  scheduled: 'Liberações agendadas',
  account_id: 'Conta',
  account_name: 'Empresa',
  customer: 'Cliente empresarial no Asaas',
  fiscal_ref: 'Referência fiscal',
  psp_ref: 'Homologação no PSP',
  due_days: 'Prazo de pagamento (dias)',
  credit_limit_cents: 'Limite de crédito (centavos)',
  credit_limit: 'Limite de crédito',
  programs: 'Programas',
  authorization_id: 'Autorização de recebimento',
  wallet_id: 'Carteira recebedora',
  ownership_ref: 'Referência da titularidade',
  revoked_at: 'Revogada em',
  signal: 'Sinal',
  ...proximidade.campos,
  ...tarifas.campos,
};
const STATUS: Record<string, string> = { inventory: 'Inventário', pilot: 'Piloto', authorized: 'Autorizada' };
const ROLES: Record<string, string> = { passenger: 'passageiro', driver: 'motorista' };
const MONEY = new Set(['base_cents', 'km_cents', 'minute_cents', 'minimum_cents', 'example_cents', 'surcharge_cents']);
const INSTANT = new Set(['until_at', 'release_until', 'valid_until', 'valid_from', 'from', 'until', 'revoked_at']);

export const fieldLabel = (key: string) => LABELS[key] ?? key;
export function showValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Ligado' : 'Desligado';
  if (MONEY.has(key) && typeof value === 'number') return formatCents(value);
  if (key === 'commission_bps') return value ? tarifas.comissao.sim : tarifas.comissao.nao;
  if (INSTANT.has(key) && typeof value === 'string') return whenSP(value);
  if (key === 'status' && typeof value === 'string') return STATUS[value] ?? value;
  if (key === 'roles' && Array.isArray(value)) return value.map((r) => ROLES[String(r)] ?? String(r)).join(' e ');
  if (key === 'scheduled' && Array.isArray(value))
    return value.length === 0
      ? 'nenhuma'
      : value
          .map((r) => {
            const row = (r ?? {}) as Record<string, unknown>;
            return `${String(row.evidence_ref ?? '—')} de ${whenSP(String(row.valid_from))} a ${whenSP(String(row.valid_until))}`;
          })
          .join('; ');
  if (typeof value === 'object') return JSON.stringify(value);
  if ((key === 'signal' || key === '') && sinais.nomes[String(value)]) return sinais.nomes[String(value)];
  return String(value);
}

export const PROPOSAL_NOTE = 'A proposta só vale depois que outro administrador financeiro ativo aprovar. Ela vence em 72 horas.';
