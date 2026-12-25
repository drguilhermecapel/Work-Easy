import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { clientDraftOf, EMPTY_CLIENT, loadClients, searchClients } from '../../components/pro/clientDraft';
import ClientForm from '../../components/pro/ClientForm';
import FocusedStatus from '../../components/ui/FocusedStatus';
import { BOOKING_STATUS_LABELS, QUOTE_STATUS_LABELS } from '../../components/pro/labels';
import MoreOptions from '../../components/pro/MoreOptions';
import { useProvider } from '../../components/pro/proContext';
import Button from '../../components/ui/Button';
import { cardClassRoomy, linkClass, simpleInput, simpleSecondaryButton } from '../../components/ui/classes';
import EmptyState from '../../components/ui/EmptyState';
import Field from '../../components/ui/Field';
import LinkButton from '../../components/ui/LinkButton';
import { simpleScope } from '../../components/ui/simpleScope';
import { clientes as t } from '../../copy/trabalho/clientes';
import { currentMarket } from '../../lib/market';
import { formatCents } from '../../lib/money';
import { formatPhoneBR } from '../../lib/phone';
import { formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useOpenForm } from '../../lib/useOpenForm';
import { clientHistory, deleteClient, type ClientRow, type HistoryEntry } from '../../services/proClients';
import { clientsCsv, csvFileName, downloadCsv } from '../../services/proExport';

/** The address of the empty form: /pro/clientes#novo. */
const NEW = 'novo';
const HISTORY_SHOWN = 10;
/** Up to here the whole list is on two or three screens, and a search box would only be one more thing to read. */
const WITHOUT_SEARCH = 5;

/** Clients saved since the list was last read, also by a form the person had already left. */
const arrived = new Map<string, ClientRow>();
const sorted = (rows: ClientRow[]) => [...rows].sort((a, b) => a.name.localeCompare(b.name, currentMarket().locale));

const History: React.FC<{ entries: HistoryEntry[] }> = ({ entries }) => (
  <MoreOptions label={t.historico(entries.length)}>
    <ul className="space-y-2 text-base text-gray-700">
      {entries.slice(0, HISTORY_SHOWN).map(entry => {
        const [day, cents] = [formatDateBR(entry.at.toISOString()), formatCents(entry.cents)];
        return (
          <li key={entry.key} className="break-words">
            {entry.kind === 'booking'
              ? t.atendimento(day, findOccupation(entry.occupationSlug)?.name ?? entry.occupationSlug, cents, BOOKING_STATUS_LABELS[entry.status])
              : t.orcamentoDe(day, entry.title, cents, QUOTE_STATUS_LABELS[entry.status])}
          </li>
        );
      })}
    </ul>
    {entries.length > HISTORY_SHOWN && <p className="text-base text-gray-600">{t.ultimos(HISTORY_SHOWN)}</p>}
  </MoreOptions>
);

const ClientCard: React.FC<{ client: ClientRow; entries: HistoryEntry[]; onEdit: () => void }> = ({ client, entries, onEdit }) => (
  <li className={`${cardClassRoomy} space-y-3`}>
    <div className="text-base text-gray-700">
      <h2 className="text-lg font-bold text-gray-900 break-words">{client.name}</h2>
      {client.phone && <p>{formatPhoneBR(client.phone)}</p>}
      {client.email && <p className="break-words">{client.email}</p>}
      {client.origin === 'platform' && <p>{t.peloWorkEasy}</p>}
      {client.notes && <p className="whitespace-pre-line break-words">{client.notes}</p>}
    </div>
    {/* Only the clients the person brought: the database refuses to book for one that came by the platform */}
    {client.origin === 'own' && <Link to={`/pro/agenda?cliente=${client.id}`} className={simpleSecondaryButton}>{t.marcar}</Link>}
    <div className="flex flex-wrap gap-x-6">
      <Link to={`/pro/orcamentos?cliente=${client.id}`} className={`${linkClass} inline-flex min-h-11 items-center text-base`}>{t.orcamento}</Link>
      <LinkButton aria-label={t.mudarDe(client.name)} onClick={onEdit}>{t.mudar}</LinkButton>
    </div>
    {entries.length > 0 && <History entries={entries} />}
  </li>
);

const frame = `mx-auto max-w-xl space-y-6 ${simpleScope}`;

/** `/pro/clientes` on the simple screens: who the person works for, and the form alone while it is open. */
const ClientesSimples: React.FC = () => {
  const { provider } = useProvider();
  const { data, error, reload } = useAsync(() => {
    arrived.clear();
    return loadClients(provider.id);
  }, provider.id);
  // The list after what was saved or deleted in this visit: no need to read everything again
  const [changed, setChanged] = useState<ClientRow[] | null>(null);
  // The form in place of the list: #novo, or the id of the client that changes
  const form = useOpenForm();
  const [filter, setFilter] = useState('');
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);

  if (!data) return error ? <div className={frame}><ErrorAlert error={error} withAction onRetry={reload} /></div> : <PageStatus />;
  const known = changed ?? data.list;
  const late = [...arrived.values()].filter(client => !known.some(item => item.id === client.id));
  const list = late.length > 0 ? sorted([...known, ...late]) : known;

  // Over the list as it is by then: two answers may arrive in any order
  const finish = (next: (rows: ClientRow[]) => ClientRow[], text: string) => {
    setChanged(rows => next(rows ?? data.list));
    form.close({ saved: true });
    // What was typed in the search could hide the client just saved
    setFilter('');
    setNotice(before => ({ id: (before?.id ?? 0) + 1, text }));
  };
  const saved = (client: ClientRow) => {
    arrived.set(client.id, client);
    finish(rows => sorted([...rows.filter(item => item.id !== client.id), client]), t.salvo(client.name));
  };
  const remove = async (id: string) => {
    await deleteClient(id);
    arrived.delete(id);
    finish(rows => rows.filter(item => item.id !== id), t.apagado);
  };
  const show = (id: string) => {
    setNotice(null);
    form.show(id);
  };

  const client = list.find(item => item.id === form.open);
  if (client || form.open === NEW) {
    const id = client?.id;
    return (
      <div className={frame}>
        <ClientForm
          providerId={provider.id}
          initial={client ? clientDraftOf(client) : EMPTY_CLIENT}
          onSaved={saved}
          onCancel={form.close}
          onDelete={id && !data.withHistory.has(id) ? () => remove(id) : undefined}
        />
      </div>
    );
  }
  const visible = searchClients(list, filter);
  return (
    <div className={frame}>
      {notice && <FocusedStatus key={notice.id}>{notice.text}</FocusedStatus>}
      {list.length === 0 ? (
        <EmptyState title={t.nenhum} text={t.nenhumTexto} action={{ label: t.novo, onClick: () => show(NEW) }} />
      ) : (
        <>
          <Button variant="simple" onClick={() => show(NEW)}>{t.novo}</Button>
          {list.length > WITHOUT_SEARCH && (
            <Field id="cli-busca" label={t.procurar}>
              <input id="cli-busca" type="search" className={simpleInput} value={filter} onChange={e => setFilter(e.target.value)} />
            </Field>
          )}
          {visible.length === 0 && <p role="status" className="text-base text-gray-700">{t.ninguem}</p>}
          <ul className="space-y-3">
            {visible.map(client => (
              <ClientCard
                key={client.id}
                client={client}
                entries={clientHistory(client.id, data.historyBookings, data.historyQuotes)}
                onEdit={() => show(client.id)}
              />
            ))}
          </ul>
          <MoreOptions>
            <Button variant="secondary" onClick={() => downloadCsv(csvFileName('clientes', todayInSaoPaulo()), clientsCsv(list))}>{t.baixar}</Button>
          </MoreOptions>
        </>
      )}
    </div>
  );
};

export default ClientesSimples;
