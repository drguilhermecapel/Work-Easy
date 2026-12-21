// Rules of the one-screen registration (plan QT-02), apart from the components so the tests read them directly.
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
  coverage: Coverage;
  registryNumber: string;
  registryUf: string;
  /** The occupation of the link that opened the screen, already applied: a different link applies again. */
  fromLink: string;
  /** The person answered as a visitor and went to sign in: those answers come before an older place in the list. */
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
  typed.replace(/^\s*(eu\s+)?(trabalho|atuo|trabalhei|trabalhava)\s+(com|como|de|na|no|em)\s+/i, '');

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

export type WorkerField = 'nome' | 'oque' | 'registro' | 'estado' | 'onde' | 'celular';
export type WorkerErrors = Partial<Record<WorkerField, string>>;

/** The limit start_provider applies. */
const NAME_MAX = 120;

/** What is missing, in the order of the screen. */
export const checkWorker = (
  answers: { name: string; phone: string; occupation: boolean; district: boolean; registryNumber: string; registryUf: string },
  asksRegistry: boolean,
): WorkerErrors => ({
  ...(answers.name.trim().length < 2 ? { nome: t.nomeErro } : answers.name.trim().length > NAME_MAX ? { nome: t.nomeLongoErro } : {}),
  ...(!answers.occupation ? { oque: t.oQueErro } : {}),
  ...(asksRegistry && !answers.registryNumber.trim() ? { registro: t.registroNumeroErro } : {}),
  ...(asksRegistry && !answers.registryUf ? { estado: t.registroEstadoErro } : {}),
  ...(!answers.district ? { onde: t.ondeErro } : {}),
  ...(!toE164MobileBR(answers.phone) ? { celular: t.celularErro } : {}),
});
