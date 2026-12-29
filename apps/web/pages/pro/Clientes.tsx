import React, { Suspense, lazy, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Pencil, Plus } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { formatCents } from '../../lib/money';
import { newId } from '../../lib/newId';
import { formatPhoneBR } from '../../lib/phone';
import { formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useJourney } from '../../lib/useJourney';
import { clientHistory, deleteClient, formatCpfCnpj, saveClient, type ClientRow, type HistoryEntry } from '../../services/proClients';
import { parseCpfCnpj } from '../../services/proFormat';
import { clientsCsv, csvFileName, downloadCsv } from '../../services/proExport';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { changedDocument, clientDraftOf, EMPTY_CLIENT, loadClients, searchClients, type ClientDraft } from '../../components/pro/clientDraft';
import ProPage from '../../components/pro/ProPage';
import { useProvider } from '../../components/pro/proContext';
import { BOOKING_STATUS_LABELS, QUOTE_STATUS_LABELS } from '../../components/pro/labels';
import { Badge, Card, ConfirmButton, EmptyState, Field, SectionTitle } from '../../components/pro/ui';
import { inputClass, linkClass, primaryButton, secondaryButton } from '../../components/pro/styles';

// The same page in everyday words, on the simple screens
const SimpleClients = lazy(() => import('./ClientesSimples'));

const ClientForm: React.FC<{ providerId: string; initial: ClientDraft; onDone: () => void; onCancel: () => void }> = ({
  providerId,
  initial,
  onDone,
  onCancel,
}) => {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const documentInput = useRef<HTMLInputElement>(null);
  const [newOne] = useState(newId);
  const set = (key: 'name' | 'phone' | 'email' | 'notes' | 'cpfCnpj', value: string) => setDraft(current => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    // A bad document stops here, next to its field
    const document = changedDocument(draft, initial);
    if (document && !parseCpfCnpj(document)) {
      setDocumentError('Informe um CPF ou CNPJ válido (11 ou 14 números).');
      documentInput.current?.focus();
      return;
    }
    setDocumentError(null);
    setBusy(true);
    try {
      await saveClient({
        id: draft.id,
        newId: newOne,
        providerId,
        name: draft.name,
        phone: draft.phone,
        email: draft.email,
        notes: draft.notes,
        cpfCnpj: document,
      });
      onDone();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-label={draft.id ? 'Editar cliente' : 'Novo cliente'}>
      <Field id="cli-nome" label="Nome">
        <input id="cli-nome" className={inputClass} autoComplete="off" value={draft.name} onChange={e => set('name', e.target.value)} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field id="cli-telefone" label="Celular com DDD (opcional)">
          <input id="cli-telefone" className={inputClass} type="tel" autoComplete="off" value={draft.phone} onChange={e => set('phone', e.target.value)} />
        </Field>
        <Field id="cli-email" label="E-mail (opcional)">
          <input id="cli-email" className={inputClass} type="email" autoComplete="off" value={draft.email} onChange={e => set('email', e.target.value)} />
        </Field>
      </div>
      {draft.documentLocked ? (
        <p className="text-sm text-gray-600">
          CPF ou CNPJ para cobranças: {draft.hasDocument ? 'cadastrado' : 'não cadastrado'}. Este cliente tem conta no WorkEasy e o documento só ele pode alterar.
        </p>
      ) : (
        <Field
          id="cli-documento"
          label="CPF ou CNPJ (para cobranças)"
          hint="Opcional. O Asaas exige o documento para emitir uma cobrança. Fica salvo no cadastro e só você vê. Apague o campo e salve para remover."
          error={documentError}
        >
          <input
            id="cli-documento"
            ref={documentInput}
            className={inputClass}
            inputMode="numeric"
            autoComplete="off"
            value={draft.cpfCnpj}
            onChange={e => {
              set('cpfCnpj', e.target.value);
              setDocumentError(null);
            }}
            onBlur={e => {
              const digits = parseCpfCnpj(e.target.value);
              if (digits) set('cpfCnpj', formatCpfCnpj(digits));
            }}
          />
        </Field>
      )}
      <Field id="cli-notas" label="Anotações (opcional)" hint="Só você vê. Evite dados de saúde ou outros dados sensíveis do cliente.">
        <textarea id="cli-notas" className={inputClass} rows={3} maxLength={4000} value={draft.notes} onChange={e => set('notes', e.target.value)} />
      </Field>
      <ErrorAlert error={error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={primaryButton} disabled={busy}>
          {busy ? 'Salvando…' : 'Salvar cliente'}
        </button>
        <button type="button" className={secondaryButton} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
};

const HISTORY_SHOWN = 10;

/** Bookings and quotes of one client, newest first; collapsed so the list stays short. */
const History: React.FC<{ entries: HistoryEntry[] }> = ({ entries }) => {
  if (entries.length === 0) return null;
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-sm text-primary font-medium">Histórico ({entries.length})</summary>
      <ul className="mt-2 space-y-1 text-sm text-gray-700">
        {entries.slice(0, HISTORY_SHOWN).map(entry => (
          <li key={entry.key}>
            {formatDateBR(entry.at.toISOString())} ·{' '}
            {entry.kind === 'booking'
              ? `Atendimento de ${findOccupation(entry.occupationSlug)?.name ?? entry.occupationSlug} · ${BOOKING_STATUS_LABELS[entry.status]}`
              : `Orçamento "${entry.title}" · ${QUOTE_STATUS_LABELS[entry.status]}`}{' '}
            · {formatCents(entry.cents)}
          </li>
        ))}
      </ul>
      {entries.length > HISTORY_SHOWN && (
        <p className="text-xs text-gray-500 mt-1">Mostrando os {HISTORY_SHOWN} mais recentes de {entries.length}.</p>
      )}
    </details>
  );
};

const Clients: React.FC = () => {
  const { provider } = useProvider();
  const clients = useAsync(() => loadClients(provider.id), provider.id);
  const [editing, setEditing] = useState<ClientDraft | null>(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<unknown>(null);

  const visible = useMemo(() => searchClients(clients.data?.list ?? [], filter), [clients.data, filter]);

  if (clients.loading && !clients.data) return <PageStatus />;

  const remove = async (client: ClientRow) => {
    setError(null);
    try {
      await deleteClient(client.id);
      clients.reload();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="space-y-5">
      <ErrorAlert error={clients.error} />
      <ErrorAlert error={error} />
      {editing ? (
        <Card as="section">
          <SectionTitle id="cli-form">{editing.id ? 'Editar cliente' : 'Novo cliente'}</SectionTitle>
          <ClientForm
            providerId={provider.id}
            initial={editing}
            onCancel={() => setEditing(null)}
            onDone={() => {
              setEditing(null);
              clients.reload();
            }}
          />
        </Card>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <button type="button" className={primaryButton} onClick={() => setEditing(EMPTY_CLIENT)}>
            <Plus size={16} aria-hidden="true" /> Novo cliente
          </button>
          {(clients.data?.list.length ?? 0) > 0 && (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => downloadCsv(csvFileName('clientes', todayInSaoPaulo()), clientsCsv(clients.data?.list ?? []))}
            >
              <Download size={16} aria-hidden="true" /> Exportar CSV
            </button>
          )}
          {(clients.data?.list.length ?? 0) > 0 && (
            <Field id="cli-busca" label="Buscar cliente" className="flex-1 min-w-48">
              <input id="cli-busca" type="search" className={inputClass} value={filter} onChange={e => setFilter(e.target.value)} />
            </Field>
          )}
        </div>
      )}
      {clients.data && clients.data.list.length === 0 && !editing && (
        <EmptyState>
          Você ainda não tem clientes cadastrados. Guarde aqui os contatos dos clientes que você já atende para criar atendimentos, orçamentos
          e cobranças. Quem fecha um serviço pelo WorkEasy entra aqui sozinho.
        </EmptyState>
      )}
      {clients.data && clients.data.list.length > 0 && visible.length === 0 && <EmptyState>Nenhum cliente encontrado.</EmptyState>}
      <ul className="space-y-3">
        {visible.map(client => (
          <Card as="li" key={client.id}>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h2 className="font-bold text-gray-900 break-words min-w-0">{client.name}</h2>
              <Badge className={client.origin === 'platform' ? 'bg-purple-100 text-purple-800' : 'bg-gray-100 text-gray-700'}>
                {client.origin === 'platform' ? 'Veio pelo WorkEasy' : 'Cliente próprio'}
              </Badge>
            </div>
            <p className="text-sm text-gray-600 break-words">
              {[formatPhoneBR(client.phone), client.email].filter(Boolean).join(' · ') || 'Sem contato cadastrado'}
            </p>
            <p className="text-sm text-gray-500 mt-1">Documento cadastrado: {client.cpf_cnpj ? 'sim' : 'não'}</p>
            {client.notes && <p className="text-sm text-gray-500 mt-1 whitespace-pre-line break-words">{client.notes}</p>}
            <History entries={clientHistory(client.id, clients.data?.historyBookings ?? [], clients.data?.historyQuotes ?? [])} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3">
              <button type="button" className={secondaryButton} onClick={() => setEditing(clientDraftOf(client))} aria-label={`Editar ${client.name}`}>
                <Pencil size={14} aria-hidden="true" /> Editar
              </button>
              <Link to={`/pro/agenda?cliente=${client.id}`} className={`${linkClass} text-sm`}>Novo atendimento</Link>
              <Link to={`/pro/orcamentos?cliente=${client.id}`} className={`${linkClass} text-sm`}>Novo orçamento</Link>
              {clients.data?.withHistory.has(client.id) ? (
                <p className="text-sm text-gray-500">Não pode ser excluído: tem atendimentos ou orçamentos no histórico.</p>
              ) : (
                <ConfirmButton label="Excluir" question={`Excluir ${client.name}?`} confirmLabel="Sim, excluir" onConfirm={() => remove(client)} />
              )}
            </div>
          </Card>
        ))}
      </ul>
    </div>
  );
};

const Clientes: React.FC = () => {
  const { isNew } = useJourney('trabalho');
  return <ProPage title="Clientes">{isNew ? <Suspense fallback={<PageStatus />}><SimpleClients /></Suspense> : <Clients />}</ProPage>;
};

export default Clientes;
