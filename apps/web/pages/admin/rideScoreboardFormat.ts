import type { ScoreCriterion, ScoreMarket, ScorePlatform, Scoreboard } from '../../services/o17Scoreboard';

// Labels shared by the scoreboard page and its panels (DD126).

export const MARKETS: Record<ScoreMarket, string> = {
  corrida_avulsa: 'Corrida avulsa',
  transporte_prestador: 'Transporte de prestador',
};
export const PLATFORMS: Record<ScorePlatform, string> = { web: 'Web', android: 'Android', ios: 'iOS', todas: 'Todas' };
export const MARKET_OPTIONS = Object.keys(MARKETS) as ScoreMarket[];
export const PLATFORM_OPTIONS = Object.keys(PLATFORMS) as ScorePlatform[];

/** "PAR-603 · Táxi com preço final · BR, São Paulo, Corrida avulsa, Todas, taxi". */
export const criterionLabel = (c: ScoreCriterion) =>
  `${c.par_id} · ${c.subcapability} · ${c.country}, ${c.city}, ${MARKETS[c.market]}, ${PLATFORMS[c.platform]}${
    c.modality ? ', ' + c.modality : ''
  }`;

export const allCriteria = (board: Scoreboard) => board.journeys.flatMap((journey) => journey.criteria);

/** "28/11/2026" from "2026-11-28". */
export const dayText = (iso: string | null | undefined) => {
  if (!iso) return 'sem data';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

export const row = 'space-y-1 border-t border-gray-100 pt-3 first:border-t-0 first:pt-0';
