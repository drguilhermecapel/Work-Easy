import type { TaxiRouteRefusal } from '../../../../services/rideTaxiMoto';

// Plain sentences of the PAR-603 refusals, shown before the codes are listed in lib/errors.ts.
export const TAXI_MOTO_REFUSALS: Record<string, string> = {
  ride_modality_unavailable: 'Esta modalidade não está disponível para este trajeto e horário. Nenhuma cotação foi criada.',
  ride_taxi_fare_unavailable:
    'Não há regra tarifária de táxi admitida para este embarque e destino. Nenhuma cotação foi criada.',
  ride_moto_clearance_missing: 'Nenhum condutor de moto liberado atende este trajeto agora. Nenhuma cotação foi criada.',
  ride_moto_clearance_expired:
    'A liberação ou o seguro da moto vence antes do fim da viagem. Escolha outro horário ou outra modalidade.',
  ride_moto_vehicle_irregular: 'A moto disponível está com o veículo irregular e não pode levar passageiro.',
  ride_moto_helmet_missing: 'Não há capacete disponível para o passageiro. A viagem de moto não foi cotada.',
  ride_moto_area_not_permitted: 'O embarque ou o destino fica fora das áreas permitidas para moto.',
  ride_moto_road_not_permitted: 'Uma das vias informadas não é permitida para moto. Revise as vias do trajeto.',
  ride_moto_roads_required: 'Informe ao menos uma via do trajeto. A moto só é cotada com as vias que você informa.',
  requote_required: 'O preço mudou desde a consulta. Faça uma nova cotação antes de confirmar.',
  invalid_transition: 'O trajeto só pode ser recusado antes da saída para o embarque.',
};

export const REFUSAL_REASONS: { code: TaxiRouteRefusal; label: string }[] = [
  { code: 'road_blocked', label: 'Via bloqueada ou interditada' },
  { code: 'unsafe_route', label: 'Trajeto inseguro' },
  { code: 'outside_permit_area', label: 'Fora da área da permissão' },
  { code: 'vehicle_issue', label: 'Problema no veículo' },
  { code: 'other', label: 'Outro motivo (descreva)' },
];

export const FARE_KIND: Record<string, string> = {
  meter: 'taxímetro admitido',
  table: 'tabela de preço fixo',
};
/** "pelo taxímetro admitido" / "pela tabela de preço fixo". */
export const BY_FARE_KIND: Record<string, string> = {
  meter: 'pelo taxímetro admitido',
  table: 'pela tabela de preço fixo',
};
