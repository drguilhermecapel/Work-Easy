import { DEFAULT_SETTINGS } from '../../config/features';
import type { BooleanSettingKey, NumberSettingKey } from '../../services/admin';
// Wording and shape of each setting the administration screen edits.

/** Fixed warning shown next to every money feature switch. */
export const LEGAL_NOTICE = 'Depende de parecer jurídico e de conta Asaas configurada.';

export interface BooleanDef {
  key: BooleanSettingKey;
  title: string;
  /** What the feature does once it is on. */
  what: string;
  /** What is true for the users while it is off (the starting state). */
  whileOff: string;
  /** Why it cannot be turned on yet: no rule of the system uses it (admin_set_setting refuses it too). */
  locked?: string;
}

export const BOOLEAN_DEFS: BooleanDef[] = [
  {
    key: 'commission_enabled',
    title: 'Comissão da plataforma',
    what: 'Habilita a comissão de 10% em cada serviço intermediado, sem teto. Exige liberação da ocupação, aceite do profissional e comissão recorrente ligada.',
    whileOff: 'Desligada, novos aceites ficam sem comissão. Atendimentos já aceitos preservam o valor contratado.',
  },
  {
    key: 'service_recurring_commission_enabled',
    title: 'Comissão recorrente de 10%',
    what: 'Permite novos aceites nas ocupações liberadas com termos publicados. Requer a comissão da plataforma ligada.',
    whileOff: 'Novas contratações ficam sem comissão. Os valores contratados nos atendimentos já aceitos são preservados.',
  },
  {
    key: 'escrow_enabled',
    title: 'Pagamento retido',
    what: 'O valor pago fica na conta Asaas da plataforma. Quando o cliente confirma o atendimento, a parte do profissional é enviada por Pix, sem nenhum toque seu. Sem resposta nem reclamação em 7 dias, ela é enviada do mesmo jeito.',
    whileOff: 'Desligado, o pagamento novo segue direto para o profissional. O que já está retido continua esperando a confirmação do cliente.',
    locked: 'O Asaas respondeu em 31/12/2026 que não autoriza este uso. Por isso não pode ser ligado.',
  },
];

export interface NumberDef {
  key: NumberSettingKey;
  title: string;
  label: string;
  hint: string;
  show: (value: number) => string;
  toText: (value: number) => string;
}

export const NUMBER_DEFS: NumberDef[] = [
  {
    key: 'proposal_limit',
    title: 'Propostas por pedido',
    label: 'Quantidade máxima',
    hint: 'Quantas propostas um pedido recebe antes de fechar para novas.',
    show: value => `${value}`,
    toText: String,
  },
  {
    key: 'labor_lock_days_per_week',
    title: 'Dias por semana com o mesmo profissional para esta família',
    label: 'Dias por semana',
    hint: 'Na ocupação com trava trabalhista. A regra de empregados domésticos (LC 150/2015) fala em mais de 2 dias por semana; mude só com parecer jurídico.',
    show: value => `${value} ${value === 1 ? 'dia' : 'dias'}`,
    toText: String,
  },
];

export const SETTING_FIELDS = {
  proposal_limit: 'proposalLimit',
  labor_lock_days_per_week: 'laborLockDaysPerWeek',
} as const satisfies Record<NumberSettingKey, keyof typeof DEFAULT_SETTINGS>;
