import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { falha } from '../../copy/comum/falha';
import { clientes as t } from '../../copy/trabalho/clientes';
import { simples } from '../../copy/trabalho/simples';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/newId';
import { toE164BR } from '../../lib/phone';
import { formatCpfCnpj, saveClient, type ClientRow } from '../../services/proClients';
import { parseCpfCnpj } from '../../services/proFormat';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import { cardClassRoomy, simpleInput } from '../ui/classes';
import Field from '../ui/Field';
import LinkButton from '../ui/LinkButton';
import { changedDocument, type ClientDraft } from './clientDraft';
import DeleteButton from './DeleteButton';
import { fieldLook } from './fieldLook';
import MoreOptions from './MoreOptions';
import { forgetClient, keepClient, sendClient, sentClient, typedClient } from './newClient';
import { useFormFocus } from '../ui/useFormFocus';
import { useLateNotice } from '../ui/useLateNotice';

interface Props {
  providerId: string;
  initial: ClientDraft;
  /** The entry of the history of a new client: the list closes it when the client is saved, whoever is waiting (newClient.ts). */
  entry?: string;
  onSaved: (client: ClientRow) => void;
  onCancel: () => void;
  /** Absent for a client with a job or a quote: the database refuses, and the form says why. */
  onDelete?: () => Promise<void>;
}

/** Name and phone; what else the list keeps about a client is under "Mais opções". */
const ClientForm: React.FC<Props> = ({ providerId, initial, entry = '', onSaved, onCancel, onDelete }) => {
  // Who comes back while a new client is being saved finds it here, and waits for the same answer
  const [sent] = useState(() => (initial.id ? null : sentClient(providerId)));
  const [kept, setKept] = useState(() => (initial.id ? null : typedClient(providerId)));
  const [draft, setDraft] = useState(kept ?? initial);
  const [busy, setBusy] = useState(sent !== null && !sent.failed);
  useEffect(() => {
    if (!draft.id && !busy) keepClient(providerId, draft);
  }, [providerId, draft, busy]);
  const [attempts, setAttempts] = useState(0);
  const [error, setError] = useState<unknown>(null);
  // What an e-mail looks like is decided in one place, when saving: the refused one is remembered to be shown under its field
  const [refusedEmail, setRefusedEmail] = useState<string | null>(null);
  const late = useLateNotice();
  const root = useRef<HTMLFormElement>(null);
  // Two quick taps come before the button is drawn as disabled, and would put the client in the list twice
  const sending = useRef(busy);
  useFormFocus(root, true, attempts);

  const set = (key: 'name' | 'phone' | 'email' | 'notes' | 'cpfCnpj', value: string) => setDraft(current => ({ ...current, [key]: value }));
  const cpfCnpj = changedDocument(draft, initial);
  const wrong = {
    name: draft.name.trim() ? null : t.faltaNome,
    phone: draft.phone.trim() && !toE164BR(draft.phone) ? t.celularErrado : null,
    email: draft.email === refusedEmail ? t.emailErrado : null,
    document: cpfCnpj && !parseCpfCnpj(cpfCnpj) ? t.cpfErrado : null,
  };
  const shown = (text: string | null) => (attempts > 0 ? text : null);

  const failed = (err: unknown) => {
    if (err instanceof AppError && err.code === 'invalid_email') {
      setRefusedEmail(draft.email);
      setAttempts(count => count + 1);
    } else {
      setError(err);
    }
    sending.current = false;
    setBusy(false);
  };
  const waited = useEffectEvent(onSaved);
  const lost = useEffectEvent(failed);
  useEffect(() => {
    if (!sent || sent.failed) return;
    let here = true;
    sent.answer.then(client => here && waited(client), err => here && lost(err));
    return () => {
      here = false;
    };
  }, [sent]);
  useEffect(() => {
    if (entry) sent?.entries.add(entry);
  }, [sent, entry]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    if (Object.values(wrong).some(Boolean)) return setAttempts(count => count + 1);
    sending.current = true;
    setBusy(true);
    setError(null);
    const going = draft.id || draft.newId ? draft : { ...draft, newId: newId() };
    setDraft(going);
    const answer = saveClient({ id: draft.id, newId: going.newId, providerId, name: draft.name, phone: draft.phone, email: draft.email, notes: draft.notes, cpfCnpj });
    // The list tells about a new one; whoever changed one and closed the form is told here
    const list = draft.id ? undefined : '/pro/clientes';
    (draft.id ? answer : sendClient(providerId, going, answer, entry)).then(
      client => {
        late.done(t.salvo(client.name), '/pro/clientes');
        onSaved(client);
      },
      err => {
        late.failed(falha.oQue.cliente(draft.name.trim()), err, list);
        failed(err);
      },
    );
  };

  return (
    <form ref={root} onSubmit={submit} noValidate aria-label={draft.id ? t.mudar : t.novo} className={`${cardClassRoomy} scroll-mt-20 space-y-5`}>
      <h2 className="text-lg font-bold text-gray-800">{draft.id ? t.mudar : t.novo}</h2>
      {kept && !busy && (
        <div className="text-base text-gray-700">
          <p>{simples.orcamento.guardado}</p>
          <LinkButton onClick={() => { setKept(null); setDraft(initial); }}>{simples.orcamento.doZero}</LinkButton>
        </div>
      )}
      {/* What changed after the tap would not be saved, nor said */}
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        <Field id="cli-nome" label={t.nome} error={shown(wrong.name)}>
          <input id="cli-nome" className={fieldLook(shown(wrong.name))} autoComplete="off" value={draft.name} onChange={e => set('name', e.target.value)} />
        </Field>
        <Field id="cli-telefone" label={t.celular} error={shown(wrong.phone)}>
          <input id="cli-telefone" className={fieldLook(shown(wrong.phone))} type="tel" autoComplete="off" value={draft.phone} onChange={e => set('phone', e.target.value)} />
        </Field>
        <ErrorAlert error={error} />
        <Button type="submit" variant="simple" disabled={busy}>{busy ? t.salvando : t.salvar}</Button>
        {/* What was written before is never out of sight: it could go with the name of somebody else */}
        <MoreOptions hint={t.maisDica} open={Boolean(kept && (kept.email || kept.notes || kept.cpfCnpj))}>
          <Field id="cli-email" label={t.email} error={shown(wrong.email)}>
            <input id="cli-email" className={fieldLook(shown(wrong.email))} type="email" autoComplete="off" value={draft.email} onChange={e => set('email', e.target.value)} />
          </Field>
          {draft.documentLocked ? (
            <p className="text-base text-gray-700">{t.cpfDele}</p>
          ) : (
            <Field id="cli-documento" label={t.cpf} hint={t.cpfDica} error={shown(wrong.document)}>
              <input
                id="cli-documento"
                className={fieldLook(shown(wrong.document))}
                inputMode="numeric"
                autoComplete="off"
                value={draft.cpfCnpj}
                onChange={e => set('cpfCnpj', e.target.value)}
                onBlur={e => {
                  const digits = parseCpfCnpj(e.target.value);
                  if (digits) set('cpfCnpj', formatCpfCnpj(digits));
                }}
              />
            </Field>
          )}
          <Field id="cli-notas" label={t.anotacoes} hint={t.anotacoesDica}>
            <textarea id="cli-notas" className={simpleInput} rows={3} maxLength={4000} value={draft.notes} onChange={e => set('notes', e.target.value)} />
          </Field>
          {draft.id && (onDelete
            ? <DeleteButton label={t.apagar} question={t.apagarPergunta} confirmLabel={t.apagarSim} onDelete={onDelete} />
            : <p className="text-base text-gray-700">{t.naoApaga}</p>)}
        </MoreOptions>
      </fieldset>
      <LinkButton onClick={() => { if (!draft.id && !busy) forgetClient(providerId); onCancel(); }}>{t.cancelar}</LinkButton>
    </form>
  );
};

export default ClientForm;
