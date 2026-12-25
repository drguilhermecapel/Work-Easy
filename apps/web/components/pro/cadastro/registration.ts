import { meuCadastro } from '../../../copy/trabalho/meuCadastro';
import { AppError } from '../../../lib/errors';
import { getVerificationPlan, type VerificationPlan } from '../../../services/verificationPlan';

// The registration after the questions has one address. It shows the documents one by one, then a short list, and each
// part has a screen of its own there (?parte=bairros), so the phone's Back works and any screen can point to a part.

export const REGISTRATION = '/pro/cadastro';

/** Where the questions of the registration are kept until it is created (lib/useDraft.ts). */
export const WORKER_DRAFT = 'cadastro-trabalho';

export type RegistrationPart = keyof typeof meuCadastro.partes;

export const partHref = (part: RegistrationPart): string => `${REGISTRATION}?parte=${part}`;

/** The part named in the address. An unknown one is ignored: the registration itself opens. */
export const partOf = (value: string | null): RegistrationPart | null =>
  value !== null && Object.hasOwn(meuCadastro.partes, value) ? (value as RegistrationPart) : null;

/** Focuses a field with its label and its error in view: with big letters the bar at the bottom could cover the error. */
export const showField = (field: HTMLElement | null): void => {
  field?.focus({ preventScroll: true });
  field?.closest('div')?.scrollIntoView?.({ block: 'start' });
};

/** Without the plan these screens could ask for the wrong file, so here it is a failure to try again. */
export const readPlan = async (providerId: string): Promise<VerificationPlan> => {
  const plan = await getVerificationPlan(providerId);
  if (!plan) throw new AppError('server_error');
  return plan;
};
