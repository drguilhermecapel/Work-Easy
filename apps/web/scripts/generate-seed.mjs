#!/usr/bin/env node
// Generates two files from the catalog and the neighborhood list:
//   supabase/seed.sql    development seed, loaded by `supabase db reset`
//   supabase/catalog.sql production catalog, applied by .github/workflows/deploy-supabase.yml
// Both come from the same statements (catalog/areas.json + catalog/policies.json ->
// areas, occupations, occupation_policies; data/neighborhoods.json + data/neighborhood-coordinates.json ->
// neighborhoods). An occupation with "active": false left the catalog and stays in the database (is_active, DD252).
// "into" is the main service it became part of (merged_into, DD253); the main one also gets its names as synonyms, which
// is how the server finds it by the old name.
// Run with `npm run db:seed`; test/seed.test.ts fails when either file is out of date.
//
// data/neighborhoods.json holds the places served: the 96 districts of the city of São Paulo and
// the other 38 cities of its metropolitan region (DD246), one row each with `city` (Lei Complementar
// estadual 1.139/2011; zone "Grande São Paulo"). The districts are grouped in
// zones by the region of their subprefeitura, as published by the Prefeitura de São
// Paulo (SMUL/Infocidade, table "Área, população e densidade demográfica por
// subprefeitura e distrito, 1970-2022"):
// https://drive.prefeitura.sp.gov.br/cidade/secretarias/upload/chamadas/314-03_censo_r5-sub-distr_dens-demo_1970-2022_final_1715873407.htm
// List of the 32 subprefeituras:
// https://prefeitura.sp.gov.br/web/subprefeituras/subprefeituras/mapa
//
// data/neighborhood-coordinates.json holds the centre of each place ([latitude, longitude], 4 decimals), for the search
// by distance (DD252). Districts: centre of the area of the official district map (GeoSampa, Prefeitura de São Paulo,
// copy at https://github.com/codigourbano/distritos-sp). Cities: seat of the municipality, by IBGE code
// (https://github.com/kelvins/municipios-brasileiros). A place without coordinates still works: see the migration
// 20261230210001_search_by_distance.sql. The file is apart so that the site does not download it.
//
// No dependencies; the output is deterministic so the test can compare it byte by byte.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEED_PATH = join(ROOT, 'supabase', 'seed.sql');
const CATALOG_PATH = join(ROOT, 'supabase', 'catalog.sql');
const CHUNK = 500;

/** SQL string literal; null and undefined become NULL. */
export const sqlString = value => (value === null || value === undefined ? 'null' : `'${String(value).replace(/'/g, "''")}'`);

const sqlBool = value => (value ? 'true' : 'false');

const sqlInt = value => {
  if (!Number.isInteger(value)) throw new Error(`not an integer: ${value}`);
  return String(value);
};

/** A coordinate in degrees, or NULL when the place has none. */
const sqlDegrees = (value, limit) => {
  if (value === undefined) return 'null';
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) throw new Error(`not a coordinate: ${value}`);
  return String(value);
};

/** Items a Postgres array written as text takes without quotes: the enum values and almost every link. */
const PLAIN_ITEM = /^[\w:/.?=&%#~+@-]+$/;

/**
 * Postgres array, without its type: in an INSERT the column gives it. The casts alone were 230 kB of a catalog that has to fit
 * in one request (MAX_REQUEST in scripts/check-catalog-sql.mjs). Plain items go as '{a,b}', which any column reads; the others
 * as array['a b', 'c'], which is text[].
 */
export const sqlArray = values => {
  if (!Array.isArray(values)) throw new Error('expected an array');
  if (values.every(item => PLAIN_ITEM.test(item) && item.toLowerCase() !== 'null')) return `'{${values.join(',')}}'`;
  return `array[${values.map(sqlString).join(', ')}]`;
};

const chunks = (rows, size) => {
  const out = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
};

const upsert = (table, columns, rows, conflict) => {
  if (rows.length === 0) return [];
  const updates = columns.filter(c => c !== conflict).map(c => `${c} = excluded.${c}`).join(',\n  ');
  return chunks(rows, CHUNK).map(
    part =>
      `insert into public.${table} (${columns.join(', ')}) values\n` +
      part.map(values => `  (${values.join(', ')})`).join(',\n') +
      `\non conflict (${conflict}) do update set\n  ${updates};\n`,
  );
};

const POLICY_COLUMNS = [
  ['occupation_slug', null],
  ['regulated', 'regulated'],
  ['regulator_body', 'regulatorBody'],
  ['registry_name', 'registryName'],
  ['legal_basis', 'legalBasis'],
  ['verification', 'verification'],
  ['background_check', 'backgroundCheck'],
  ['billing', 'billing'],
  ['rating_ranking', 'ratingRanking'],
  ['labor_lock', 'laborLock'],
  ['provider_type', 'providerType'],
  ['audience_minors', 'audienceMinors'],
  ['price_units', 'priceUnits'],
  ['locations', 'locations'],
  ['notes', 'notes'],
  ['confidence', 'confidence'],
  ['sources', 'sources'],
];

const policyValues = (slug, p) => [
  sqlString(slug),
  sqlBool(p.regulated),
  sqlString(p.regulatorBody ?? ''),
  sqlString(p.registryName ?? ''),
  sqlString(p.legalBasis ?? ''),
  sqlArray(p.verification ?? []),
  sqlBool(p.backgroundCheck),
  sqlString(p.billing),
  sqlBool(p.ratingRanking),
  sqlBool(p.laborLock),
  sqlString(p.providerType),
  sqlBool(p.audienceMinors),
  sqlArray(p.priceUnits ?? []),
  sqlArray(p.locations ?? []),
  sqlString(p.notes ?? ''),
  sqlString(p.confidence ?? 'a_confirmar'),
  sqlArray(p.sources ?? []),
];

/**
 * Validates the catalog and builds the upsert statements (no header) in memory.
 * @param {{ areas: { areas: Array<{slug: string, name: string, description?: string, icon?: string,
 *   occupations: Array<{slug: string, name: string, synonyms?: string[], active?: boolean, into?: string}>}> },
 *   policies: Record<string, object>,
 *   neighborhoods: Array<{name: string, slug: string, zone: string, city?: string}>,
 *   coordinates?: Record<string, number[]> }} input
 * @returns {{ counts: Record<'areas' | 'occupations' | 'policies' | 'neighborhoods', number>, statements: string[] }}
 */
function buildCatalog({ areas, policies, neighborhoods, coordinates = {} }) {
  const areaList = areas.areas;
  const occupations = areaList.flatMap(area => area.occupations.map(o => ({ ...o, areaSlug: area.slug })));

  const occupationSlugs = new Set(occupations.map(o => o.slug));
  if (occupationSlugs.size !== occupations.length) throw new Error('duplicate occupation slug in catalog/areas.json');
  const bySlug = new Map(occupations.map(o => [o.slug, o]));
  const merged = occupations.filter(o => o.into !== undefined);
  const lostMerges = merged.filter(o => o.active !== false || !bySlug.has(o.into) || bySlug.get(o.into).active === false);
  if (lostMerges.length > 0) throw new Error(`"into" must go from a retired service to an active one: ${lostMerges.map(o => o.slug).join(', ')}`);
  const names = new Map();
  for (const o of merged) names.set(o.into, [...(names.get(o.into) ?? []), o.name.toLocaleLowerCase('pt-BR'), ...(o.synonyms ?? [])]);
  // The database refuses to add or approve an occupation without a policy (it cannot know which
  // documents to ask for), so the catalog must never ship one.
  const unpoliced = occupations.filter(o => !policies[o.slug]).map(o => o.slug);
  if (unpoliced.length > 0) throw new Error(`occupations without policy in catalog/policies.json: ${unpoliced.join(', ')}`);
  const orphan = Object.keys(policies).filter(slug => !occupationSlugs.has(slug));
  if (orphan.length > 0) throw new Error(`policies without occupation: ${orphan.join(', ')}`);

  const placeSlugs = new Set(neighborhoods.map(n => n.slug));
  const lost = Object.keys(coordinates).filter(slug => !placeSlugs.has(slug));
  if (lost.length > 0) throw new Error(`coordinates without neighborhood: ${lost.join(', ')}`);

  const areaRows = areaList.map((area, index) => [
    sqlString(area.slug),
    sqlString(area.name),
    sqlString(area.description ?? null),
    sqlString(area.icon ?? null),
    sqlInt(index),
  ]);
  // The active ones first: a merged one points at a row that is already there
  const occupationRows = [...occupations].sort((a, b) => Number(a.active === false) - Number(b.active === false)).map(o => [
    sqlString(o.slug),
    sqlString(o.areaSlug),
    sqlString(o.name),
    sqlArray([...new Set([...(o.synonyms ?? []), ...(names.get(o.slug) ?? [])])]),
    sqlBool(o.active !== false),
    sqlString(o.into),
  ]);
  const policyRows = occupations.map(o => policyValues(o.slug, policies[o.slug]));
  const neighborhoodRows = [...neighborhoods]
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map(n => [sqlString(n.city ?? 'São Paulo'), sqlString(n.name), sqlString(n.slug), sqlString(n.zone),
      sqlDegrees(coordinates[n.slug]?.[0], 90), sqlDegrees(coordinates[n.slug]?.[1], 180)]);

  const counts = {
    areas: areaRows.length,
    occupations: occupationRows.length,
    policies: policyRows.length,
    neighborhoods: neighborhoodRows.length,
  };
  const statements = [
    ...upsert('areas', ['slug', 'name', 'description', 'icon', 'sort'], areaRows, 'slug'),
    ...upsert('occupations', ['slug', 'area_slug', 'name', 'synonyms', 'is_active', 'merged_into'], occupationRows, 'slug'),
    ...upsert('occupation_policies', POLICY_COLUMNS.map(([column]) => column), policyRows, 'occupation_slug'),
    ...upsert('neighborhoods', ['city', 'name', 'slug', 'zone', 'latitude', 'longitude'], neighborhoodRows, 'slug'),
  ];
  return { counts, statements };
}

const countsLine = ({ areas, occupations, policies, neighborhoods }) =>
  `${areas} areas, ${occupations} occupations, ${policies} policies, ${neighborhoods} neighborhoods.`;

/**
 * Development seed (supabase/seed.sql): loaded by `supabase db reset` after the migrations.
 * @param {Parameters<typeof buildCatalog>[0]} input
 * @returns {string}
 */
export function generateSeedSql(input) {
  const { counts, statements } = buildCatalog(input);
  return [
    '-- GENERATED by scripts/generate-seed.mjs from catalog/*.json and data/neighborhoods.json.',
    '-- Do not edit by hand: run `npm run db:seed`.',
    `-- ${countsLine(counts)}`,
    '',
    ...statements,
  ].join('\n');
}

/**
 * Production catalog (supabase/catalog.sql): the same upserts as the seed, in one transaction,
 * and nothing else. deploy-supabase.yml applies it after the migrations, so it never depends on
 * development data.
 * @param {Parameters<typeof buildCatalog>[0]} input
 * @returns {string}
 */
export function generateCatalogSql(input) {
  const { counts, statements } = buildCatalog(input);
  return [
    '-- GENERATED by scripts/generate-seed.mjs from catalog/*.json and data/neighborhoods.json.',
    '-- Production catalog: applied after the migrations by .github/workflows/deploy-supabase.yml.',
    '-- Same rows as supabase/seed.sql. Do not edit by hand: run `npm run db:seed`.',
    `-- ${countsLine(counts)}`,
    '',
    'begin;',
    ...statements,
    'commit;',
    '',
  ].join('\n');
}

/** Reads the JSON inputs from the repository. */
export function readSeedInputs(root = ROOT) {
  const read = path => JSON.parse(readFileSync(join(root, path), 'utf8'));
  return {
    areas: read('catalog/areas.json'),
    policies: read('catalog/policies.json'),
    neighborhoods: read('data/neighborhoods.json'),
    coordinates: read('data/neighborhood-coordinates.json'),
  };
}

export const seedPath = SEED_PATH;
export const catalogPath = CATALOG_PATH;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const inputs = readSeedInputs();
  writeFileSync(SEED_PATH, generateSeedSql(inputs));
  writeFileSync(CATALOG_PATH, generateCatalogSql(inputs));
  console.log(`wrote ${SEED_PATH}`);
  console.log(`wrote ${CATALOG_PATH}`);
}
