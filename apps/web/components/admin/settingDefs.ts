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
    what: 'Quando ligado, o valor pago fica retido até o atendimento ser liberado.',
    whileOff: 'Enquanto estiver desligado, nenhum valor é retido: o pagamento segue direto para o profissional.',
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

/**
 * Internal switches (platform_settings.internal = true): only administrators read them, and they change by the
 * audited admin_set_setting. The screen lists them under "Outras chaves" until the "O que está ligado" screen (FD-12).
 */
export interface InternalSwitchDef {
  key: string;
  title: string;
  what: string;
  whileOff: string;
  /** Plan package that created the switch. */
  origin: string;
}

export const INTERNAL_SWITCH_DEFS: InternalSwitchDef[] = [
  {
    key: 'notify_failover_enabled',
    title: 'Avisos com ordem de canais',
    what: 'Cada aviso tenta WhatsApp e depois e-mail, na mesma rodada, até um canal entregar. O e-mail leva o link do item, o envio sai em segundos e os avisos de cadastro aprovado, com pendência, não aprovado, de ocupação liberada e de pedido encerrado passam a existir.',
    whileOff: 'Desligada, cada aviso usa um só canal, como antes: sem o canal configurado, o aviso não é entregue.',
    origin: 'FD-09',
  },
  {
    key: 'progressive_verification_enabled',
    title: 'Documentos pedidos por etapa',
    what: 'Para enviar o cadastro bastam documento e selfie. Antecedentes, registro e os demais documentos continuam obrigatórios antes de aprovar a ocupação. O cadastro fiscal passa a ser a conta de recebimento, exigida antes de qualquer cobrança.',
    whileOff: 'Desligada, todos os documentos são pedidos antes do envio, como antes. Ligar em produção só com a resposta escrita do advogado sobre o cadastro fiscal (pergunta 15). Desligar depois não desfaz aprovações já dadas.',
    origin: 'QT-03',
  },
  {
    key: 'ride_guest_external_enabled',
    title: 'Outros apps de corrida sem conta',
    what: 'Quem ainda não tem conta escolhe embarque e destino e abre outro aplicativo de corrida sem entrar. Nada é registrado para essa pessoa. Vale só com a lista de outros aplicativos ligada.',
    whileOff: 'Desligada, quem não tem conta precisa entrar antes de ver os outros aplicativos, como antes. Ligar em produção só com a resposta escrita do advogado (decisão 18 do plano).',
    origin: 'CP-03',
  },
];
