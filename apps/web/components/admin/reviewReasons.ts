import type { VerificationStep } from '../../catalog/types';

// Ready reasons to return a document (plan QT-06). `text` is what the person reads, so it says how to fix it.

export interface ReviewReason {
  id: string;
  label: string;
  text: string;
  /** Only for these steps; without it, for every document. */
  steps?: VerificationStep[];
}

export const OTHER_REASON = 'outro';

const REASONS: ReviewReason[] = [
  { id: 'ilegivel', label: 'Foto ilegível', text: 'Não deu para ler. Tire outra foto, com mais luz e sem tremer.' },
  { id: 'cortado', label: 'Documento cortado', text: 'O documento saiu cortado. Tire outra foto com as quatro pontas aparecendo.' },
  { id: 'vencido', label: 'Documento vencido', text: 'O documento está vencido. Envie um que ainda esteja na validade.' },
  {
    id: 'selfie',
    label: 'Selfie não corresponde',
    text: 'Não deu para reconhecer você na selfie. Tire outra, de frente, com luz e sem óculos escuros.',
    steps: ['documento_selfie'],
  },
  { id: OTHER_REASON, label: 'Outro', text: '' },
];

export const reviewReasonsFor = (step: VerificationStep): ReviewReason[] => REASONS.filter(reason => !reason.steps || reason.steps.includes(step));
