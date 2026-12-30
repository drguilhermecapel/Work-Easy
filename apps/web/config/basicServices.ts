/**
 * The everyday services offered as one-tap options where a professional says what else they do (DD252): what most
 * people of this work combine. Every other service is in the full list. test/catalog.test.ts checks that each one is
 * in the catalog.
 */
export const BASIC_SERVICES: readonly string[] = [
  'diarista', 'passadeira', 'jardineiro', 'pintor', 'pedreiro', 'montador-de-moveis', 'baba', 'cuidador-de-idosos', 'secretario-executivo',
];

/** The limit of save_my_occupations and start_provider: the main service and nine more. */
export const MAX_OTHER_SERVICES = 9;
