// Label maps and visibility rules shared by the passenger ride page (Corridas) and its cards.
import { formatCents } from '../../lib/money';
import { APP_TIME_ZONE } from '../../lib/timezone';
import type { RideFunding, RidePayerLabel } from '../../services/rides';

export const reserveOpen = ['requested', 'accepted'];
export const blockReadable = ['requested', 'accepted', 'arriving', 'boarded'];
/** The stage 6 modality of a quote leg, as the quote states it; empty for an ordinary ride. */
export function modeLabel(leg: { block?: string; block_minutes?: number; intercity?: boolean; empty_return_cents?: number | null }) {
  if (leg.block) return `Por hora · bloco de ${leg.block_minutes ? leg.block_minutes + ' min' : leg.block} · excedente só com extensão aceita`;
  if (leg.intercity) return 'Entre municípios' + (typeof leg.empty_return_cents === 'number' ? ` · retorno do motorista sem passageiro ${formatCents(leg.empty_return_cents)}, incluído no preço` : '');
  return '';
}

export const fare = (value: number | null | undefined) => typeof value === 'number' ? formatCents(value) : 'Restrito ao pagador';
export const payers: Record<RidePayerLabel, string> = {
  passenger: 'Passageiro', client: 'Cliente', provider: 'Profissional',
  sponsor: 'Quem pediu a viagem', family: 'Grupo familiar', companion: 'Acompanhante',
};
const mandates = { sponsor: 'quem pediu esta viagem', family: 'o grupo familiar', companion: 'o acompanhante' };
/** The route as the viewer may read it: who pays for somebody else's ride does not see it. */
export const path = (leg: { origin: string; destination: string }, funding?: RideFunding | null) =>
  leg.origin === 'Reservado ao passageiro' ? (funding ? 'Trajeto reservado a quem viaja' : 'Trajeto reservado ao profissional') : `${leg.origin} → ${leg.destination}`;
/** Who a funded quote or leg is to the viewer, in one sentence; empty for a plain one. */
export function fundingLabel(funding?: RideFunding | null) {
  if (!funding) return '';
  const account = funding.account_name ? ' ' + funding.account_name : '';
  if (funding.kind === 'voucher') {
    const cents = typeof funding.voucher_cents === 'number'
      ? ` · voucher de ${formatCents(funding.voucher_cents)} · ${funding.excess_cents ? `diferença de ${formatCents(funding.excess_cents)} por conta de quem viaja` : 'sem diferença para quem viaja'}`
      : '';
    return `Viagem a trabalho pela empresa${account}${cents}.`;
  }
  const who = (funding.mandate_kind ? mandates[funding.mandate_kind] : 'outra pessoa') + (funding.mandate_kind === 'family' ? account : '');
  if (funding.role === 'rider') return `Quem paga: ${who}. O preço fica com quem paga; o embarque e a ajuda do plantão ficam com você.`;
  if (funding.role === 'payer') return `Você paga esta viagem (${payers[funding.mandate_kind ?? 'passenger'].toLowerCase()}). O trajeto fica reservado a quem viaja.`;
  return `Viagem paga por ${who}.`;
}
const formatTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: APP_TIME_ZONE });
export const when = (iso: string) => formatTime.format(new Date(iso));
export const statusNames: Record<string, string> = {
  requested: 'Aguardando motorista', offered: 'Em oferta', assigned: 'Motorista confirmado', accepted: 'Motorista confirmado',
  arriving: 'Motorista a caminho do embarque', boarded: 'Em viagem', completed: 'Viagem concluída', cancelled: 'Cancelada',
  unknown: 'Verificação pela operação', scheduled: 'Agendada', awaiting_consent: 'Aguardando aceites',
  declined: 'Recusada', expired: 'Expirada', superseded: 'Substituída', pending: 'Pendente',
};
export const primary = 'rounded-xl bg-primary px-4 py-2 font-semibold text-white disabled:opacity-50';
export const secondary = 'rounded-xl border border-gray-300 bg-white px-4 py-2 font-semibold text-gray-800 disabled:opacity-50';

export const activeStages = ['boarded', 'arriving', 'accepted', 'assigned', 'offered', 'requested', 'scheduled'];
