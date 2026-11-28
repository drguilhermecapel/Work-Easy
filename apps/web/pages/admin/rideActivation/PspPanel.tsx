import { useState } from 'react';
import { dangerButton } from '../../../components/admin/styles';
import { isFuture, toInstant, useModeAction, whenSP } from '../../../components/mobility/modes/modeState';
import { liveOf, rideActivation, type ActivationDomain, type ActivationOverview, type StateRecord } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { useEvidence } from './useEvidence';
import { ProposeFrame, TextInput, type PanelProps } from './ui';

// PSP and finance release (domain "psp" of 20261128100703): the live corridor direction in the
// PSP (contract reference, platform wallet, validity) and the live finance release. No API key,
// token, payer or driver wallet is typed here: those stay with the PSP onboarding.

export interface FinanceState {
  enabled: boolean;
  evidence_ref: string | null;
  until_at: string | null;
}
export interface CorridorState {
  origin: string;
  destination: string;
  contract_ref: string;
  platform_wallet: string;
  valid_until: string;
  active?: boolean;
}
export interface PspLive {
  finance: FinanceState;
  corridors: CorridorState[];
}

const LABELS: Record<string, string> = {
  enabled: 'Liberação',
  evidence_ref: 'Referência da evidência',
  until_at: 'Validade',
  origin: 'Origem',
  destination: 'Destino',
  contract_ref: 'Referência do contrato',
  platform_wallet: 'Carteira da plataforma',
  valid_until: 'Validade',
  valid_from: 'Início',
  method: 'Meio',
  active: 'Em vigor',
};
const INSTANTS = new Set(['until_at', 'valid_until', 'valid_from']);

function show(key: string, value: unknown) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return key === 'active' ? (value ? 'Sim' : 'Não') : value ? 'Ligada' : 'Desligada';
  if (INSTANTS.has(key) && typeof value === 'string') return whenSP(value);
  if (key === 'method' && value === 'pix') return 'Pix';
  return String(value);
}

/** One live record, with the labels of the PSP and payment method domains. */
export function Facts({ title, state }: { title: string; state: object }) {
  return (
    <div>
      <h4 className="font-semibold text-gray-900">{title}</h4>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {Object.entries(state).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-gray-600">{LABELS[k] ?? k}</dt>
            <dd className="break-all text-gray-900">{show(k, v)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Stop now, or bring the end forward to a date ahead: one administrator, at once, with a reason. */
export function StopForm({
  id,
  domain,
  target,
  what,
  reload,
}: {
  id: string;
  domain: ActivationDomain;
  target: StateRecord;
  what: string;
  reload: () => void;
}) {
  const action = useModeAction(reload);
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    const text = reason.trim();
    if (!text) return setProblem('Informe o motivo.');
    const instant = until ? toInstant(until) : null;
    if (until && !isFuture(instant))
      return setProblem('A nova data de fim precisa estar à frente. Para parar agora, deixe a data em branco.');
    setProblem('');
    const finalTarget = instant ? { ...target, until: instant } : target;
    void action.run('stop:' + domain + JSON.stringify(finalTarget) + text, async (key) => {
      const stop = await rideActivation.disable(domain, finalTarget, text, key);
      setReason('');
      setUntil('');
      if (stop.changed === false) return `Nada mudou (${what}): já estava desligado ou terminava antes.`;
      return instant ? `Fim antecipado registrado (${what}).` : `Desligamento registrado (${what}).`;
    });
  }
  return (
    <form
      aria-label={'Desligar ou encurtar ' + what}
      className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <TextInput id={id + '-motivo'} label={'Motivo (' + what + ')'} value={reason} onChange={setReason} max={300} required={false} />
      <TextInput
        id={id + '-fim'}
        label="Novo fim (opcional)"
        type="datetime-local"
        value={until}
        onChange={setUntil}
        required={false}
        hint="Em branco, desliga agora."
      />
      <button type="submit" className={dangerButton} disabled={action.busy} aria-busy={action.busy}>
        {until ? 'Encurtar' : 'Desligar'}
      </button>
      <div className="sm:col-span-3">
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
        {action.message}
      </div>
    </form>
  );
}

function Problem({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="text-sm text-red-700">
      {text}
    </p>
  ) : null;
}

function ProposeFinance({ reload }: PanelProps) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [problem, setProblem] = useState('');
  function submit() {
    if (evidence.problem) return setProblem(evidence.problem);
    setProblem('');
    const input = {
      domain: 'psp',
      target: { scope: 'finance' },
      payload: {},
      evidenceRef: evidence.ref,
      validUntil: evidence.instant!,
    };
    void action.run('finance:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `Proposta para ligar a liberação financeira enviada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id="liberacao-financeira"
      title="Propor liberação financeira"
      intro="A evidência é a aprovação do financeiro arquivada, com o resultado da homologação do PSP. Ligar ou ampliar a validade passa por outro administrador."
      busy={action.busy}
      onSubmit={submit}
      message={
        <>
          <Problem text={problem} />
          {action.message}
        </>
      }
    >
      {evidence.fields('financeira')}
    </ProposeFrame>
  );
}

const WALLET = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ProposeCorridor({ reload }: PanelProps) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [contract, setContract] = useState('');
  const [wallet, setWallet] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    if (!origin.trim() || !destination.trim() || !contract.trim()) return setProblem('Informe origem, destino e a referência do contrato.');
    if (!WALLET.test(wallet.trim())) return setProblem('A carteira da plataforma é o identificador do PSP no formato 8-4-4-4-12.');
    if (evidence.problem) return setProblem(evidence.problem);
    setProblem('');
    const input = {
      domain: 'psp',
      target: {
        scope: 'corridor',
        origin: origin.trim(),
        destination: destination.trim(),
      },
      payload: {
        contract_ref: contract.trim(),
        platform_wallet: wallet.trim().toLowerCase(),
      },
      evidenceRef: evidence.ref,
      validUntil: evidence.instant!,
    };
    void action.run('corridor:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `Proposta para o sentido ${input.target.origin} → ${input.target.destination} enviada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id="liberacao-corredor"
      title="Propor sentido do corredor no PSP"
      intro="Um registro por sentido. As duas áreas precisam estar com cobrança ligada no ambiente real. Nunca informe chave de API, token nem dados de pagador ou motorista."
      busy={action.busy}
      onSubmit={submit}
      message={
        <>
          <Problem text={problem} />
          {action.message}
        </>
      }
    >
      <TextInput id="corredor-origem" label="Origem" value={origin} onChange={setOrigin} max={120} />
      <TextInput id="corredor-destino" label="Destino" value={destination} onChange={setDestination} max={120} />
      <TextInput id="corredor-contrato" label="Referência do contrato" value={contract} onChange={setContract} />
      <TextInput
        id="corredor-carteira"
        label="Carteira da plataforma"
        value={wallet}
        onChange={setWallet}
        max={36}
        hint="Identificador da carteira da plataforma no PSP, como consta no contrato."
      />
      {evidence.fields('corredor')}
    </ProposeFrame>
  );
}

export default function PspPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const live = liveOf<PspLive>(overview, 'psp');
  const finance = live?.finance ?? overview.finance_release;
  const corridors = live?.corridors ?? [];
  return (
    <div className="space-y-5">
      <section aria-labelledby="liberacao-psp" className="space-y-3">
        <h3 id="liberacao-psp" className="text-lg font-semibold text-gray-900">
          PSP e liberação financeira no ambiente real
        </h3>
        <div className="space-y-2 rounded-xl border border-gray-200 p-4">
          <Facts title="Liberação financeira" state={finance} />
          {finance.enabled && (
            <StopForm id="financeira-parar" domain="psp" target={{ scope: 'finance' }} what="a liberação financeira" reload={reload} />
          )}
        </div>
        <h4 className="font-semibold text-gray-900">Sentidos do corredor</h4>
        {corridors.length === 0 && <p className="text-sm text-gray-700">Nenhum sentido do corredor registrado no PSP do ambiente real.</p>}
        {corridors.map((c) => (
          <div key={c.origin + '→' + c.destination} className="space-y-2 rounded-xl border border-gray-200 p-4">
            <Facts title={c.origin + ' → ' + c.destination} state={c} />
            {c.active && (
              <StopForm
                id={'corredor-parar-' + c.origin + '-' + c.destination}
                domain="psp"
                target={{
                  scope: 'corridor',
                  origin: c.origin,
                  destination: c.destination,
                }}
                what={'o sentido ' + c.origin + ' → ' + c.destination}
                reload={reload}
              />
            )}
          </div>
        ))}
      </section>
      <ProposeFinance reload={reload} />
      <ProposeCorridor reload={reload} />
    </div>
  );
}
