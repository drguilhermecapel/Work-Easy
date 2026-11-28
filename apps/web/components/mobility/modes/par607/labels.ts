import type { TransitLineKind, TransitRequestKind, TransitRequestStatus } from '../../../../services/rideTransit';

// Plain sentences and labels of PAR-607, shown before the codes are listed in lib/errors.ts.
export const TRANSIT_REFUSALS: Record<string, string> = {
  ride_modality_unavailable: 'Esta modalidade não está disponível nesta área agora. Nenhum pedido foi criado.',
  ride_transit_unit_unavailable: 'O operador não tem unidade livre nesta área agora. Nenhum pedido foi criado.',
  ride_transit_request_open: 'Você já tem um pedido aberto deste tipo. Encerre ou cancele o anterior antes de pedir outro.',
  ride_transit_request_closed: 'Este pedido já foi encerrado e não aceita mais esta ação.',
  ride_transit_request_expired: 'O pedido venceu sem confirmação do operador. Faça um novo pedido se ainda precisar.',
};

export const REQUEST_KINDS: { code: TransitRequestKind; label: string }[] = [
  { code: 'bike', label: 'Bicicleta' },
  { code: 'scooter', label: 'Patinete' },
  { code: 'transit_ticket', label: 'Bilhete de linha' },
  { code: 'boat', label: 'Bilhete de barco' },
];
export const KIND_LABEL: Record<TransitRequestKind, string> = {
  bike: 'Bicicleta',
  scooter: 'Patinete',
  transit_ticket: 'Bilhete de linha',
  boat: 'Bilhete de barco',
};
export const LINE_KIND: Record<TransitLineKind, string> = {
  bus: 'Ônibus',
  metro: 'Metrô',
  train: 'Trem',
  boat: 'Barco',
};
export const STATUS_LABEL: Record<TransitRequestStatus, string> = {
  pending: 'Aguardando confirmação do operador',
  expired: 'Vencido sem confirmação do operador',
  confirmed: 'Bilhete confirmado pelo operador',
  in_use: 'Desbloqueio confirmado pelo operador · em uso',
  declined: 'Recusado pelo operador',
  cancelled: 'Cancelado por você',
  ended: 'Uso encerrado',
};
export const INTERRUPTION_REASON: Record<string, string> = {
  works: 'obra',
  incident: 'ocorrência',
  strike: 'paralisação',
  weather: 'condição do tempo',
  other: 'outro motivo',
};
export const DECLINE_REASON: Record<string, string> = {
  no_unit: 'sem unidade disponível',
  area_closed: 'área fechada',
  operator_refused: 'recusado pelo operador',
  other: 'outro motivo',
};
