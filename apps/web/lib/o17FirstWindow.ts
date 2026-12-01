import type { ScoreMarket, ScorePlatform, Scoreboard } from '../services/o17Scoreboard';

// O17, “Piloto em São Paulo”. Each PAR has one local capability for the economic car.
// Where the transport is linked to an appointment, the last column replaces the standalone journey.
const firstWindow: [par: string, capability: string, appointmentCapability?: string][] = [
  ['PAR-101', 'Confirmar endereço, entrada e embarque', 'Confirmar embarque do prestador e entrada do atendimento'],
  ['PAR-102', 'Conferir no mapa o itinerário medido antes do aceite'],
  ['PAR-103', 'Confirmar capacidade de passageiros e bagagem no carro econômico', 'Confirmar assentos e espaço para as ferramentas do prestador'],
  ['PAR-104', 'Conferir preço, validade e previsões de embarque e chegada', 'Conferir serviço, trechos, pagadores, total e previsões antes do aceite'],
  ['PAR-105', 'Pedir agora ou reservar e acompanhar a confirmação do motorista', 'Comparar deslocamento próprio e transporte opcional e acompanhar a reserva para o atendimento'],
  ['PAR-106', 'Autorizar ou recusar parada ou novo destino e a atualização do preço'],
  ['PAR-107', 'Cancelar, reagendar e recotar com custo e histórico do trecho', 'Cancelar ou reagendar o transporte preservando o atendimento e a volta acordada'],
  ['PAR-201', 'Conferir motorista, veículo e disponibilidade durante o turno'],
  ['PAR-202', 'Redistribuir oferta recusada ou vencida com uma única atribuição'],
  ['PAR-203', 'Navegar até o embarque e o destino e retomar a etapa após perda de sinal'],
  ['PAR-206', 'Conciliar o extrato diário e semanal do motorista'],
  ['PAR-207', 'Medir espera, quilômetros vazios e renda líquida por hora'],
  ['PAR-301', 'Conferir a dupla, o veículo e o PIN no embarque'],
  ['PAR-302', 'Conversar em canal protegido e revogar o compartilhamento da viagem'],
  ['PAR-303', 'Conferir desvio e sinal antigo e acionar o plantão ou o discador'],
  ['PAR-304', 'Registrar incidente e encaminhar sinistro coberto pela apólice'],
  ['PAR-305', 'Conferir preço, PIN e emergência com tecnologia assistiva'],
  ['PAR-306', 'Confirmar assistência compatível no embarque do carro econômico'],
  ['PAR-307', 'Obter ajuda do plantão e mediar a recuperação de objeto perdido'],
  ['PAR-308', 'Avaliar, bloquear novo pareamento e recorrer da decisão'],
  ['PAR-401', 'Autorizar tarifa e adicionais do trecho em centavos', 'Autorizar separadamente serviço, deslocamento e adicionais por pagador'],
  ['PAR-402', 'Pagar por Pix e conciliar recebimento e split do trecho'],
  ['PAR-406', 'Conferir histórico e recibo por titular após liquidação'],
  ['PAR-407', 'Contestar e conciliar o estorno de Pix por pagador'],
  ['PAR-408', 'Conciliar depósito regular, tarifas e ganho líquido do motorista'],
];

export function firstWindowCapabilities(market: ScoreMarket) {
  return firstWindow.map(([par, standalone, linked]) => ({
    par, subcapability: market === 'transporte_prestador' && linked ? linked : standalone,
  }));
}

export function firstWindowDraft(board: Scoreboard, market: ScoreMarket, platform: ScorePlatform) {
  const journey = board.journeys.find((j) =>
    j.country === 'BR' && j.city.trim().toLowerCase() === 'são paulo' && j.market === market);
  const slice = journey?.criteria.filter((c) => c.platform === platform && c.modality === 'car') ?? [];
  const rows = firstWindowCapabilities(market).map(({ par, subcapability }) => {
    const existing = slice.filter((c) => c.par_id === par);
    const matches = existing.length === 1 && !existing[0].excluded &&
      existing[0].subcapability.trim().toLowerCase() === subcapability.toLowerCase();
    return { par, subcapability, existing, matches };
  });
  const matchedIds = new Set(rows.filter((row) => row.matches).map((row) => row.existing[0].id));
  const excludedIds = new Set(rows.flatMap((row) => row.existing.filter((c) => c.excluded).map((c) => c.id)));
  const conflicts = journey?.criteria.filter((c) => c.excluded ? excludedIds.has(c.id) : !matchedIds.has(c.id)) ?? [];
  return { journey, rows, missing: rows.filter((r) => !r.existing.length), conflicts, matched: matchedIds.size };
}
