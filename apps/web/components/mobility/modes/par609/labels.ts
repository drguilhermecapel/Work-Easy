import type { AvEventKind, AvTripState } from '../../../../services/rideAutonomous';

// Plain sentences and labels of PAR-609 (partner autonomous vehicle), shown before the codes are
// listed in lib/errors.ts. Rehearsal copy: nothing here promises a real vehicle or a charge.

export const AV_REFUSALS: Record<string, string> = {
  ride_modality_unavailable: 'O veículo autônomo não está disponível para este trajeto e horário. Nenhuma viagem foi criada.',
  ride_av_outside_zone: 'Origem ou destino fora da zona autorizada do parceiro. Você pode pedir uma corrida com motorista.',
  ride_av_outside_hours: 'Fora do horário autorizado da zona. Você pode pedir uma corrida com motorista.',
  ride_av_conditions_unmet:
    'A zona está suspensa por uma condição de operação (por exemplo, chuva forte). Você pode pedir uma corrida com motorista.',
  ride_av_confirmation_required: 'Para confirmar, marque que entende que o veículo não tem motorista a bordo.',
  ride_av_state_invalid: 'Esta etapa não cabe na situação atual da viagem. Atualize a lista.',
  requote_required: 'O prazo para confirmar acabou. Faça um novo pedido.',
  idempotency_conflict: 'Este pedido já foi enviado com outros dados. Atualize a lista antes de tentar de novo.',
};

export const AV_STATE: Record<AvTripState, string> = {
  awaiting_confirmation: 'Aguardando sua confirmação',
  confirmed: 'Confirmada, aguardando o parceiro',
  accepted: 'Aceita pelo parceiro',
  arriving: 'Veículo a caminho',
  in_trip: 'Em viagem',
  safe_stop: 'Parada segura',
  assisted_recovery: 'Recuperação assistida pela central remota',
  completed: 'Concluída',
  declined: 'Recusada por você',
};

export const AV_EVENT: Record<AvEventKind, string> = {
  accepted: 'Parceiro aceitou',
  arriving: 'Veículo a caminho',
  in_trip: 'Viagem iniciada',
  safe_stop: 'Parada segura',
  assisted_recovery: 'Recuperação assistida',
  completed: 'Viagem concluída',
};

export const AV_SUPPORT_CODE: Record<string, string> = {
  assisted: 'atendido pela central remota',
  rebooked: 'nova viagem combinada',
  escalated: 'encaminhado à operação',
};

/** "06:00–22:00 (São Paulo)" or "o dia todo". */
export const zoneHours = (from: string | null, until: string | null) =>
  from && until ? `${from}–${until} (São Paulo)` : 'o dia todo';
