// The one map from a database state to the words a person reads, by thing and by who reads it (plan FD-04). It is fed
// by the labels the screens use today, so old and new screens say the same; new screens import from here.
import {
  BOOKING_STATUS_LABELS as CLIENT_BOOKING,
  PAYMENT_STATUS_LABELS as CLIENT_PAYMENT,
  PROPOSAL_STATUS_LABELS as CLIENT_PROPOSAL,
  REQUEST_STATUS_LABELS,
} from '../pages/cliente/labels';
import {
  BOOKING_STATUS_LABELS as PRO_BOOKING,
  PAYMENT_STATUS_LABELS as PRO_PAYMENT,
  PROPOSAL_STATUS_LABELS as PRO_PROPOSAL,
  PROVIDER_STATUS_LABELS,
} from '../components/pro/labels';

export const STATUS = {
  pedido: { cliente: REQUEST_STATUS_LABELS },
  proposta: { cliente: CLIENT_PROPOSAL, profissional: PRO_PROPOSAL },
  atendimento: { cliente: CLIENT_BOOKING, profissional: PRO_BOOKING },
  pagamento: { cliente: CLIENT_PAYMENT, profissional: PRO_PAYMENT },
  cadastro: { profissional: PROVIDER_STATUS_LABELS },
} as const;
