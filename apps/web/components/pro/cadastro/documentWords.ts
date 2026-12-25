import { documentos as t } from '../../../copy/trabalho/documentos';
import type { VerificationPlan } from '../../../services/verificationPlan';
import type { DocumentTarget } from '../documentQueue';

/** The everyday name of a file and what has to show in it. */
export const documentWords = (plan: VerificationPlan, { step, part }: Pick<DocumentTarget, 'step' | 'part'>): { title: string; hint?: string } => {
  if (part) return { title: t.partes[part].titulo, hint: t.partes[part].dica };
  // Two occupations may ask for two different courses: only a single one goes by its name
  const asking = plan.steps.find(item => item.step === step)?.occupations ?? [];
  const course = step === 'certificado_curso' && asking.length === 1 ? t.cursos[asking[0]] : undefined;
  return { title: t.nomes[step], hint: course ?? t.dicas[step] };
};
