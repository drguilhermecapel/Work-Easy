import { useState } from 'react';
import { inputClass, secondaryButton } from '../../../components/admin/styles';
import { Field } from '../../../components/admin/ui';
import { useModeAction } from '../../../components/mobility/modes/modeState';
import { formatCents } from '../../../lib/money';
import { liveOf, rideActivation, type ActivationOverview } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { StopForm } from './PspPanel';
import { useEvidence } from './useEvidence';
import { ProposeFrame, StateList, TextInput } from './ui';

interface Contract {
  id: string;
  account_id: string;
  account_name: string;
  customer: string;
  contract_ref: string;
  fiscal_ref: string;
  psp_ref: string;
  evidence_ref: string;
  due_days: number;
  credit_limit_cents: number;
  valid_until: string;
  enabled: boolean;
  programs: string[];
}
interface Organization {
  id: string;
  name: string;
  verified: boolean;
  programs: { id: string; label: string; funding_ref: string; contract_id: string | null; used: boolean }[];
}
interface BillingLive { contracts: Contract[]; organizations: Organization[] }

function CollectionLookup() {
  const action = useModeAction();
  const [invoice, setInvoice] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof rideActivation.invoiceCollection>> | null>(null);
  const [problem, setProblem] = useState('');
  const statuses: Record<string, string> = { statement_only: 'Somente demonstrativo', available: 'Ainda não preparada', credit: 'Crédito', ready: 'Pronta para emissão',
    unknown: 'Aguardando confirmação do PSP', pending: 'Aguardando pagamento', settling: 'Em liquidação', paid: 'Recebida', refunded: 'Com devolução', cancelled: 'Cancelada', review: 'Em conferência' };
  return (
    <section aria-label="Conferir recebimento da empresa" className="space-y-3 rounded-xl border border-gray-200 p-3">
      <h3 className="font-semibold">Conferir recebimento por fatura</h3>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault(); setResult(null);
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invoice.trim())) return setProblem('Informe a referência completa da fatura exportada.');
        setProblem('');
        void action.run('billing-read:' + invoice.trim(), async () => { setResult(await rideActivation.invoiceCollection(invoice.trim())); });
      }}>
        <Field id="billing-lookup" label="Referência da fatura" hint="Disponível na exportação da composição mensal. A consulta alcança também competências antigas.">
          <input id="billing-lookup" className={inputClass} required maxLength={36} value={invoice} disabled={action.busy}
            onChange={(event) => { setInvoice(event.target.value); setResult(null); }} />
        </Field>
        <button type="submit" className={secondaryButton} disabled={action.busy}>Consultar recebimento</button>
      </form>
      {problem && <p role="alert">{problem}</p>}{action.message}
      {result && <div className="space-y-1 text-sm">
        <p className="font-semibold">{result.account_name} · {result.month.slice(0, 7)} · {statuses[result.status] ?? result.status}</p>
        <p>Total do demonstrativo: {formatCents(result.statement_cents ?? 0)}</p>
        {result.amount_cents !== undefined && <p>Cobrança: {formatCents(result.amount_cents)} · Recebido: {formatCents(result.received_cents ?? 0)} · Devolvido: {formatCents(result.refunded_cents ?? 0)} · Tarifa do PSP: {formatCents(result.fee_cents ?? 0)}</p>}
        {result.payment_id && <p>Referência no Asaas: <span className="break-all">{result.payment_id}</span></p>}
        {result.finance_review && <p className="font-semibold text-amber-900">Novas obrigações suspensas. Confira no PSP a cobrança e as devoluções, junto dos créditos das competências seguintes. Não emita outra cobrança nem compense o mesmo valor duas vezes.</p>}
      </div>}
    </section>
  );
}

export default function OrgBillingPanel({ overview, reload }: { overview: ActivationOverview; reload: () => void }) {
  const live = liveOf<BillingLive>(overview, 'org_billing') ?? { contracts: [], organizations: [] };
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [id, setId] = useState<string>(() => crypto.randomUUID());
  const [account, setAccount] = useState('');
  const [customer, setCustomer] = useState('');
  const [contractRef, setContractRef] = useState('');
  const [fiscalRef, setFiscalRef] = useState('');
  const [pspRef, setPspRef] = useState('');
  const [days, setDays] = useState('');
  const [limit, setLimit] = useState('');
  const [programs, setPrograms] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const organization = live.organizations.find((row) => row.id === account);
  const current = live.contracts.find((row) => row.id === id);

  function edit(row: Contract) {
    setId(row.id); setAccount(row.account_id); setCustomer(row.customer); setContractRef(row.contract_ref);
    setFiscalRef(row.fiscal_ref); setPspRef(row.psp_ref); setDays(String(row.due_days));
    setLimit((row.credit_limit_cents / 100).toFixed(2)); setPrograms(row.programs); setProblem('');
  }
  function startNew() {
    setId(crypto.randomUUID()); setAccount(''); setCustomer(''); setContractRef(''); setFiscalRef(''); setPspRef('');
    setDays(''); setLimit(''); setPrograms([]); setProblem('');
  }
  function submit() {
    const dueDays = Number(days);
    const creditLimit = Math.round(Number(limit.replace(',', '.')) * 100);
    if (!organization?.verified || !programs.length) return setProblem('Escolha uma empresa conferida e ao menos um programa.');
    if (!/^cus_[A-Za-z0-9_-]{1,100}$/.test(customer.trim())) return setProblem('Informe o identificador do cliente empresarial conferido no Asaas.');
    if (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 90 || !Number.isSafeInteger(creditLimit) || creditLimit < 1 || creditLimit > 100000000)
      return setProblem('Informe prazo de 1 a 90 dias e limite entre R$ 0,01 e R$ 1.000.000,00 conforme o contrato.');
    if (programs.some((program) => organization.programs.find((row) => row.id === program)?.funding_ref !== contractRef.trim()))
      return setProblem('A referência de custeio de cada programa precisa ser a mesma referência do contrato informado.');
    if (!contractRef.trim() || !fiscalRef.trim() || !pspRef.trim()) return setProblem('Informe as referências contratual, fiscal e de homologação do PSP.');
    if (evidence.problem) return setProblem(evidence.problem);
    const input = {
      domain: 'org_billing', target: { id, account_id: account },
      payload: { customer: customer.trim(), contract_ref: contractRef.trim(), fiscal_ref: fiscalRef.trim(), psp_ref: pspRef.trim(),
        due_days: dueDays, credit_limit_cents: creditLimit, programs: [...programs].sort() },
      evidenceRef: evidence.ref, validUntil: evidence.instant!,
    };
    setProblem('');
    void action.run('org-billing:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `Proposta de cobrança corporativa registrada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <section className="space-y-5" aria-label="Cobrança de empresas">
      <CollectionLookup />
      <p className="text-sm text-gray-700">O contrato autoriza cobrança pós-paga por Pix. Somente programas vinculados antes do primeiro voucher entram nessa cobrança. A fatura conserva os itens e o complemento pessoal continua fora do valor da empresa.</p>
      <p className="text-sm text-gray-700">As referências devem comprovar o regime pós-pago, o cliente empresarial no PSP, o tratamento fiscal, o prazo, o limite e a compensação de créditos na competência seguinte. Não é emitida nota fiscal por este cadastro.</p>
      {live.contracts.length === 0 && <p>Nenhum contrato de cobrança aprovado.</p>}
      {live.contracts.map((row) => (
        <div key={row.id} className="space-y-3 rounded-xl border border-gray-200 p-3">
          <StateList title={row.account_name} state={{ customer: row.customer, contract_ref: row.contract_ref, fiscal_ref: row.fiscal_ref,
            psp_ref: row.psp_ref, due_days: row.due_days, credit_limit: formatCents(row.credit_limit_cents), enabled: row.enabled, valid_until: row.valid_until,
            programs: row.programs.map((id) => live.organizations.find((org) => org.id === row.account_id)?.programs.find((program) => program.id === id)?.label ?? id) }} />
          <button type="button" className={secondaryButton} onClick={() => edit(row)}>Revisar contrato de {row.account_name}</button>
          <StopForm id={'billing-' + row.id} domain="org_billing" target={{ id: row.id, account_id: row.account_id }} what={'cobrança de ' + row.account_name} reload={reload} />
        </div>
      ))}
      {current && <button type="button" className={secondaryButton} onClick={startNew}>Preparar outro contrato</button>}
      <ProposeFrame id="cobranca-empresa-proposta" title={current ? 'Revisar contrato de cobrança' : 'Propor cobrança de empresa'}
        intro="Nenhuma cobrança é emitida ao enviar ou aprovar a proposta. A empresa abre o pagamento da competência fechada."
        busy={action.busy} onSubmit={submit} message={<>{problem && <p role="alert" className="text-red-700">{problem}</p>}{action.message}</>}>
        <Field id="billing-account" label="Empresa">
          <select id="billing-account" className={inputClass} value={account} disabled={!!current} required onChange={(event) => { setAccount(event.target.value); setPrograms([]); }}>
            <option value="">Escolha a empresa</option>
            {live.organizations.map((row) => <option key={row.id} value={row.id} disabled={!row.verified}>{row.name}{!row.verified && ' · conferência pendente'}</option>)}
          </select>
        </Field>
        <TextInput id="billing-customer" label="Cliente empresarial no Asaas" value={customer} onChange={setCustomer} hint="ID do cliente já conferido na conta de cobrança corporativa; não informe chave de API." />
        <TextInput id="billing-contract" label="Referência do contrato pós-pago" value={contractRef} onChange={setContractRef} />
        <TextInput id="billing-fiscal" label="Referência da validação fiscal" value={fiscalRef} onChange={setFiscalRef} />
        <TextInput id="billing-psp" label="Referência da homologação no PSP" value={pspRef} onChange={setPspRef} />
        <Field id="billing-days" label="Prazo após preparar a fatura (dias)"><input id="billing-days" type="number" min="1" max="90" step="1" className={inputClass} required value={days} onChange={(event) => setDays(event.target.value)} /></Field>
        <Field id="billing-limit" label="Limite de crédito contratado (R$)"><input id="billing-limit" type="number" min="0.01" max="1000000" step="0.01" className={inputClass} required value={limit} onChange={(event) => setLimit(event.target.value)} /></Field>
        <fieldset className="space-y-2"><legend className="font-semibold">Programas vinculados</legend>
          {!organization?.programs.length && <p className="text-sm">Cadastre o programa com a referência de custeio do contrato.</p>}
          {organization?.programs.map((program) => (
            <label key={program.id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={programs.includes(program.id)} disabled={program.used && program.contract_id !== id}
                onChange={(event) => setPrograms(event.target.checked ? [...programs, program.id] : programs.filter((value) => value !== program.id))} />
              <span>{program.label}{program.used && program.contract_id !== id && ' · já concedeu vouchers, permanece no custeio anterior'}</span>
            </label>
          ))}
        </fieldset>
        {evidence.fields('billing')}
      </ProposeFrame>
    </section>
  );
}
