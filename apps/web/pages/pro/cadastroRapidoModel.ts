// Rules of the registration of who wants to work (plan QT-02), apart from the components so the tests read them directly.
import { foldText } from '../../catalog/lexicalSearch';
import type { Occupation } from '../../catalog/types';
import { openServices } from '../../config/launchCell';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { toE164MobileBR } from '../../lib/phone';
import type { Coverage } from '../../services/providers';

export interface WorkerDraft {
  /** null = not touched: the screen shows the name or phone of the account. */
  name: string | null;
  phone: string | null;
  phrase: string;
  occupationSlug: string;
  /** What else they do (DD252). Absent in a draft of before. */
  others?: string[];
  neighborhoodId: string;
  /** The popular name tapped for the place ("Vila Madalena" is in Pinheiros), only to show it back. */
  neighborhoodKnown?: string;
  /** Not asked: the person says one place, and the requests come from the whole region (DD246). */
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
  coverage: 'bairro',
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

/** Whether there are requests for this work: anywhere in the region, for the services that the owner has opened. */
export const isOpenFor = (occupationSlug: string, featured: readonly string[]): boolean => openServices(featured)?.includes(occupationSlug) ?? true;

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
