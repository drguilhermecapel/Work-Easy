// The market this build is written for: city, language, currency and time zone. One place for the app (lib/market.ts),
// the prose of the public pages and scripts/prerender.mjs, which runs under bare Node (hence .mjs; types in market.d.mts).
// Same values as the row of public.markets that the migration seeds (docs/arquitetura/pracas-e-moedas.md).
export const DEFAULT_MARKET = {
  id: 'sao-paulo',
  country: 'BR',
  city: 'São Paulo',
  locale: 'pt-BR',
  currency: 'BRL',
  minorUnit: 2,
  timeZone: 'America/Sao_Paulo',
  emergencyPhone: '190',
};
