import { useState } from 'react';
import { dangerButton, inputClass, primaryButton, secondaryButton } from '../../../components/admin/styles';
import { Field } from '../../../components/admin/ui';
import { isFuture, useModeAction, whenSP } from '../../../components/mobility/modes/modeState';
import { rideActivation, type ActivationOverview, type ActivationProposal, type StateRecord } from '../../../services/rideActivation';
import { tarifas } from '../../../copy/admin/tarifas';
import { isPriceDomain } from '../../../services/rideTariffs';
import { showValue } from './format';
import { ChangeTable, type PanelProps } from './ui';

// Pending proposals with what changes, approve or reject by another administrator, withdraw by
// whoever proposed; then the last decisions and the last immediate stops.

const STATUS: Record<string, string> = {
  pending: 'Pendente',
  approved: 'Aprovada',
  rejected: 'Rejeitada',
  expired: 'Vencida',
  withdrawn: 'Retirada',
};
const targetText = (target: StateRecord) =>
  Object.keys(target).length === 0 ? 'rede' : Object.entries(target).map(([k, v]) => showValue(k, v)).join(' · ');

export function Pending({ proposal, reload }: PanelProps & { proposal: ActivationProposal }) {
  const action = useModeAction(reload);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const title = `${proposal.label} · ${targetText(proposal.target)}`;
  const noteId = 'nota-' + proposal.id;
  // A price is approved before it starts, and at least 10 minutes before; the console's own 72 hours may end first
  const start = proposal.domain === 'tariff' ? new Date(Date.parse(proposal.valid_until) - 10 * 60_000).toISOString() : proposal.expires_at;
  const limit = Date.parse(start) < Date.parse(proposal.expires_at) ? start : proposal.expires_at;
  const late = !isFuture(limit);
  function decide(approve: boolean) {
    const text = note.trim();
    if (!approve && !text) return setProblem('Escreva o motivo da rejeição.');
    setProblem('');
    void action.run(`decide:${proposal.id}:${approve}:${text}`, async (key) => {
      await rideActivation.decide(proposal.id, approve, text || null, key);
      return approve ? 'Proposta aprovada. A mudança foi gravada no ambiente real.' : 'Proposta rejeitada.';
    });
  }
  const withdraw = () =>
    void action.run('withdraw:' + proposal.id, async (key) => {
      await rideActivation.withdraw(proposal.id, key);
      return 'Proposta retirada.';
    });
  return (
    <article aria-label={'Proposta ' + title} className="space-y-3 rounded-xl border border-gray-200 p-4">
      <h4 className="font-semibold text-gray-900">{title}</h4>
      {isPriceDomain(proposal.domain) ? <p className="text-base text-gray-700">
        {tarifas.proposta(proposal.proposer_label ?? tarifas.alguem, whenSP(proposal.created_at), proposal.evidence_ref)}{' '}
        {late ? tarifas.passou : tarifas.propostaVence(whenSP(limit))}
      </p> : <p className="text-sm text-gray-700">
        Proposta por {proposal.proposer_label ?? 'administrador'} em {whenSP(proposal.created_at)}. Evidência{' '}
        {proposal.evidence_ref}, válida até {whenSP(proposal.valid_until)}. Vence em {whenSP(proposal.expires_at)}.
      </p>}
      <ChangeTable caption="O que muda" before={proposal.before} after={proposal.after} />
      {proposal.mine ? (
        <>
          <p className="text-sm text-gray-700">Você fez esta proposta: outro administrador precisa aprovar.</p>
          <button type="button" className={secondaryButton} disabled={action.busy} onClick={withdraw}>
            Retirar proposta
          </button>
        </>
      ) : (
        <>
          <Field id={noteId} label="Nota da decisão (obrigatória para rejeitar)">
            <textarea id={noteId} className={inputClass} maxLength={300} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryButton} disabled={action.busy} onClick={() => decide(true)}>
              Aprovar
            </button>
            <button type="button" className={dangerButton} disabled={action.busy} onClick={() => decide(false)}>
              Rejeitar
            </button>
          </div>
        </>
      )}
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      {action.message}
    </article>
  );
}

export default function ProposalsPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const domainLabel = (domain: string) => overview.domains.find((d) => d.domain === domain)?.label ?? domain;
  return (
    <div className="space-y-5">
      <section aria-labelledby="liberacao-pendentes" className="space-y-3">
        <h3 id="liberacao-pendentes" className="text-lg font-semibold text-gray-900">
          Propostas pendentes
        </h3>
        {overview.pending.length === 0 && <p className="text-sm text-gray-700">Nenhuma proposta pendente.</p>}
        {overview.pending.map((p) => (
          <Pending key={p.id} proposal={p} reload={reload} />
        ))}
      </section>
      <section aria-labelledby="liberacao-decisoes" className="space-y-2">
        <h3 id="liberacao-decisoes" className="text-lg font-semibold text-gray-900">
          Últimas decisões
        </h3>
        {overview.decisions.length === 0 && <p className="text-sm text-gray-700">Nenhuma decisão registrada.</p>}
        <ul className="space-y-1 text-sm">
          {overview.decisions.map((p) => (
            <li key={p.id}>
              {STATUS[p.status] ?? p.status} · {p.label} · {targetText(p.target)} · {whenSP(p.decided_at)}
              {p.approver_label ? ` · por ${p.approver_label}` : ''}
              {p.decision_note ? ` · ${p.decision_note}` : ''}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="liberacao-desligamentos" className="space-y-2">
        <h3 id="liberacao-desligamentos" className="text-lg font-semibold text-gray-900">
          Últimos desligamentos
        </h3>
        {overview.stops.length === 0 && <p className="text-sm text-gray-700">Nenhum desligamento registrado.</p>}
        <ul className="space-y-1 text-sm">
          {overview.stops.map((s) => (
            <li key={s.id}>
              {domainLabel(s.domain)} · {targetText(s.target)} · {whenSP(s.stopped_at)}
              {s.actor_label ? ` · por ${s.actor_label}` : ''} · {s.reason}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
