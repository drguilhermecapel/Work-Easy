// Rules of the registration of who wants to work (plan QT-02), apart from the components so the tests read them directly.
import { foldText } from '../../catalog/lexicalSearch';
import type { Occupation } from '../../catalog/types';
import { LAUNCH_CELL } from '../../config/launchCell';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { toE164MobileBR } from '../../lib/phone';
import type { Coverage } from '../../services/providers';
import type { NeighborhoodRow } from '../../services/types';

export interface WorkerDraft {
  /** null = not touched: the screen shows the name or phone of the account. */
  name: string | null;
  phone: string | null;
  phrase: string;
  occupationSlug: string;
  neighborhoodId: string;
  /** The popular name tapped for the district ("Vila Madalena" is in Pinheiros), only to show it back. */
  neighborhoodKnown?: string;
  /** Not asked: the zone of the district, and the person changes the districts later in the registration. */
  coverage: Coverage;
  registryNumber: string;
  registryUf: string;
  /** The occupation of the link that opened the screen, already applied: a different link applies again. */
  fromLink: string;
  /** The person answered as a visitor and went to sign in: back from there, those answers create the registration. */
  signingIn: boolean;
}

export const EMPTY_WORKER: WorkerDraft = {
  name: null,
  phone: null,
  phrase: '',
  occupationSlug: '',
  neighborhoodId: '',
  coverage: 'zona',
  registryNumber: '',
  registryUf: '',
  fromLink: '',
  signingIn: false,
};

/** "trabalho com pintura" is about painting: the opening words say nothing about the occupation. */
export const workPhrase = (typed: string): string =>
  typed.replace(/^\s*(eu\s+)?(sou(\s+uma?)?|(trabalho|atuo|trabalhei|trabalhava)\s+(com|como|de|na|no|em))\s+/i, '');

/** Enough of a word to search with. */
export const saysWork = (phrase: string): boolean => workPhrase(phrase).trim().length >= 2;

/** The guess whose name was typed whole, accents and capitals aside. */
export const namedOccupation = (phrase: string, guesses: readonly Occupation[]): Occupation | undefined =>
  guesses.find(item => foldText(item.name) === foldText(workPhrase(phrase)));

/** The districts a person would serve, by slug: the same rule start_provider applies in the database. */
export const servedDistricts = (home: NeighborhoodRow, coverage: Coverage, all: readonly NeighborhoodRow[]): string[] =>
  all
    .filter(n => n.id === home.id || coverage === 'cidade' || (coverage === 'zona' && !!home.zone && n.zone === home.zone))
    .map(n => n.slug);

/**
 * Whether there are requests for this person (plan, decision 2): one of the cell's occupations and a district of the
 * cell within reach. Without a cell saved by the owner (pilot_neighborhoods empty, or matching nothing) every
 * district is open, as in the request form.
 */
export const isOpenFor = (
  occupationSlug: string,
  districts: readonly string[],
  pilot: readonly string[],
  featured: readonly string[],
  all: readonly NeighborhoodRow[],
): boolean => {
  const cell = pilot.filter(slug => all.some(n => n.slug === slug));
  if (cell.length === 0) return true;
  const occupations: readonly string[] = featured.length > 0 ? featured : LAUNCH_CELL.occupations;
  return occupations.includes(occupationSlug) && districts.some(slug => cell.includes(slug));
};

type WorkerErrors = Partial<Record<'oque' | 'registro' | 'estado' | 'onde' | 'nome' | 'celular', string>>;

/** The limit start_provider applies. */
const NAME_MAX = 120;

/** What to do about each answer that is missing or wrong. */
export const checkWorker = (
  answers: { name: string; phone: string; phrase: string; occupation: boolean; district: boolean; registryNumber: string; registryUf: string },
  asksRegistry: boolean,
): WorkerErrors => ({
  ...(!answers.occupation ? { oque: saysWork(answers.phrase) ? t.oQueToque : t.oQueFalta } : {}),
  ...(asksRegistry && !answers.registryNumber.trim() ? { registro: t.registroNumeroErro } : {}),
  ...(asksRegistry && !answers.registryUf ? { estado: t.registroEstadoErro } : {}),
  ...(!answers.district ? { onde: t.ondeErro } : {}),
  ...(answers.name.trim().length < 2 ? { nome: t.nomeErro } : answers.name.trim().length > NAME_MAX ? { nome: t.nomeLongoErro } : {}),
  ...(!toE164MobileBR(answers.phone) ? { celular: t.celularErro } : {}),
});
