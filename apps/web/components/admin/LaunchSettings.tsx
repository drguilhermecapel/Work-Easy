import React, { useState } from 'react';
import { findOccupation } from '../../catalog';
import { LAUNCH_CELL } from '../../config/launchCell';
import { LOCAL_NEIGHBORHOODS } from '../../config/neighborhoods';
import { currentMarket } from '../../lib/market';
import { useAsync } from '../../lib/useAsync';
import { getWaitlistSummary, getWorkerWaitlistSummary, setCareLineOpen, setPilotNeighborhoods, type SettingRow, type WaitlistSummaryRow } from '../../services/admin';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import { formatDateTime } from './format';
import { inputClass, primaryButton, secondaryButton } from './styles';
import { Badge, Card, Field } from './ui';

// The two controls of the concierge pilot: which neighborhoods the request form offers and
// whether the care line is listed in the menu. Both are public settings read by the app.

const KNOWN = new Map(LOCAL_NEIGHBORHOODS.map(n => [n.slug, n.name]));
const BY_NAME = new Map(LOCAL_NEIGHBORHOODS.map(n => [n.name, n.slug]));
const CELL: readonly string[] = LAUNCH_CELL.districts;
const cellNames = CELL.map(slug => KNOWN.get(slug) ?? slug).join(', ');
const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** People waiting per district slug, from the waitlist summary (rows come per district and occupation, by name). */
const waitingBySlug = (rows: WaitlistSummaryRow[] | undefined): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const row of rows ?? []) {
    const slug = BY_NAME.get(row.neighborhood_name);
    if (slug) totals.set(slug, (totals.get(slug) ?? 0) + row.entries);
  }
  return totals;
};

const PilotNeighborhoods: React.FC<{ row: SettingRow | undefined; onSaved: () => void }> = ({ row, onSaved }) => {
  const current = Array.isArray(row?.value) ? (row.value as unknown[]).filter((item): item is string => typeof item === 'string') : [];
  const [selected, setSelected] = useState<string[]>(current);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const waitlist = useAsync(getWaitlistSummary, 'waitlist');
  const waiting = waitingBySlug(waitlist.data);
  const unknown = selected.filter(slug => !KNOWN.has(slug));
  const wanted = fold(filter.trim());
  const shown = LOCAL_NEIGHBORHOODS.filter(n => !wanted || fold(n.name).includes(wanted) || n.slug.includes(wanted));
  const zones = [...new Set(shown.map(n => n.zone || 'Outros'))].sort((a, b) => a.localeCompare(b, currentMarket().locale));
  const isCell = selected.length === CELL.length && CELL.every(slug => selected.includes(slug));

  const toggle = (slug: string) => {
    setSaved(false);
    setSelected(list => (list.includes(slug) ? list.filter(item => item !== slug) : [...list, slug]));
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (unknown.length > 0) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await setPilotNeighborhoods(selected);
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h3 className="font-bold text-gray-900">Bairros do piloto</h3>
      <p className="text-sm text-gray-600 mt-1">
        O formulário de pedido oferece só estes bairros; os outros ficam na lista de espera. Com bairros salvos, só os serviços do
        lançamento recebem pedidos, e os demais aparecem como “em breve”. Com a lista vazia, o formulário oferece todos. O
        filtro vale para o formulário: um pedido registrado pela operação continua aceito em qualquer bairro.
      </p>
      <p className="text-sm text-gray-800 mt-2">
        Hoje: {current.length === 0 ? 'todos os bairros' : current.map(slug => KNOWN.get(slug) ?? slug).join(', ')}
        {row?.updated_at && <span className="text-xs text-gray-500"> · alterado em {formatDateTime(row.updated_at)}</span>}
      </p>
      <form onSubmit={save} className="mt-3 space-y-3" noValidate>
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
          <p className="text-sm text-gray-800">
            Célula de lançamento: {cellNames}. Depois, pela ordem dos portões: {LAUNCH_CELL.nextDistricts.map(slug => KNOWN.get(slug) ?? slug).join(', ')}.
          </p>
          <Button variant="secondary" disabled={isCell} onClick={() => { setSaved(false); setSelected([...CELL]); }}>
            Marcar só a célula de lançamento
          </Button>
        </div>
        <p className="text-sm text-gray-800" aria-live="polite">
          Marcados ({selected.length}): {selected.length === 0 ? 'nenhum, o formulário oferece todos' : selected.map(slug => KNOWN.get(slug) ?? slug).join(', ')}
        </p>
        {unknown.length > 0 && (
          <p role="alert" className="text-sm text-red-700">
            Bairro não encontrado: {unknown.join(', ')}. Desmarque para salvar.
          </p>
        )}
        {unknown.map(slug => (
          <label key={slug} className="flex min-h-11 items-center gap-2 text-sm text-red-700">
            <input type="checkbox" checked onChange={() => toggle(slug)} />
            {slug} (não encontrado)
          </label>
        ))}
        <Field id="cfg-piloto-filtro" label="Procurar distrito">
          <input id="cfg-piloto-filtro" type="search" className={inputClass} value={filter} onChange={e => setFilter(e.target.value)} />
        </Field>
        <div className="max-h-96 overflow-y-auto space-y-3 rounded-lg border border-gray-200 p-3">
          {zones.length === 0 && <p className="text-sm text-gray-600">Nenhum distrito com esse nome.</p>}
          {zones.map(zone => (
            <fieldset key={zone}>
              <legend className="text-sm font-semibold text-gray-700">{zone}</legend>
              <ul className="grid gap-x-4 sm:grid-cols-2">
                {shown
                  .filter(n => (n.zone || 'Outros') === zone)
                  .map(n => (
                    <li key={n.slug}>
                      <label className="flex min-h-11 items-center gap-2 text-sm text-gray-800">
                        <input type="checkbox" checked={selected.includes(n.slug)} onChange={() => toggle(n.slug)} />
                        <span>{n.name}</span>
                        {(waiting.get(n.slug) ?? 0) > 0 && <span className="text-xs text-gray-500">· {waiting.get(n.slug)} na espera</span>}
                      </label>
                    </li>
                  ))}
              </ul>
            </fieldset>
          ))}
        </div>
        <ErrorAlert error={error} />
        {saved && <p role="status" className="text-sm text-green-700">Bairros do piloto salvos.</p>}
        <button type="submit" className={primaryButton} disabled={busy || unknown.length > 0}>
          {busy ? 'Salvando…' : 'Salvar bairros do piloto'}
        </button>
      </form>
    </Card>
  );
};

const CareLine: React.FC<{ row: SettingRow | undefined; onSaved: () => void }> = ({ row, onSaved }) => {
  const open = row?.value === true;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const set = async (value: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await setCareLineOpen(value);
      setConfirming(false);
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <Badge className={open ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'}>{open ? 'Aberta' : 'Fechada'}</Badge>
        {row?.updated_at && <span className="text-xs text-gray-500">Alterada em {formatDateTime(row.updated_at)}</span>}
      </div>
      <h3 className="font-bold text-gray-900">Linha Cuidado no menu</h3>
      <p className="text-sm text-gray-600 mt-1">
        Fechada, a linha Cuidado aparece no menu só para administradores e para quem já está nela (família com casa cadastrada, cuidador que
        recebeu oferta). As páginas continuam abrindo pelo link, que é como a operação convida uma família.
      </p>
      <p role="note" className="text-sm font-medium text-amber-800 bg-amber-50 border border-amber-100 rounded-lg p-3 mt-3">
        Abrir ao público depende de pessoa jurídica aberta, seguro de responsabilidade civil, parecer trabalhista e ao menos 3 famílias
        atendidas em modo concierge.
      </p>
      <ErrorAlert error={error} className="mt-3" />
      <div className="flex flex-wrap gap-2 mt-3">
        {open ? (
          <button type="button" className={secondaryButton} disabled={busy} onClick={() => set(false)}>
            Fechar a linha Cuidado
          </button>
        ) : confirming ? (
          <>
            <button type="button" className={primaryButton} disabled={busy} onClick={() => set(true)}>
              Confirmar: abrir para todas as contas
            </button>
            <button type="button" className={secondaryButton} disabled={busy} onClick={() => setConfirming(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <button type="button" className={secondaryButton} onClick={() => setConfirming(true)}>
            Abrir a linha Cuidado
          </button>
        )}
      </div>
    </Card>
  );
};

/** People who want to work where there are no requests yet (plan QT-02): where to open next, and for what. */
const WorkerWaitlist: React.FC = () => {
  const list = useAsync(getWorkerWaitlistSummary, 'worker-waitlist');
  return (
    <Card>
      <h3 className="font-bold text-gray-900">Querem trabalhar, na lista de espera</h3>
      <p className="text-sm text-gray-600 mt-1">Pessoas de fora da célula de lançamento, por ocupação e bairro. Nenhum documento foi pedido a elas.</p>
      <ErrorAlert error={list.error} className="mt-3" />
      {list.data && list.data.length === 0 && <p className="text-sm text-gray-600 mt-3">Ninguém na lista ainda.</p>}
      {list.data && list.data.length > 0 && (
        <ul className="mt-3 max-h-72 overflow-y-auto space-y-1 text-sm text-gray-800">
          {list.data.map(row => (
            <li key={`${row.occupation_slug}:${row.neighborhood_name}`}>
              {findOccupation(row.occupation_slug)?.name ?? row.occupation_slug} · {row.neighborhood_name}: <strong>{row.waiting}</strong>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

const LaunchSettings: React.FC<{ rows: SettingRow[]; onSaved: () => void }> = ({ rows, onSaved }) => {
  const pilot = rows.find(row => row.key === 'pilot_neighborhoods');
  return (
    <section aria-labelledby="cfg-lancamento" className="space-y-3">
      <h2 id="cfg-lancamento" className="text-lg font-bold text-gray-800">Lançamento</h2>
      <PilotNeighborhoods key={JSON.stringify(pilot?.value ?? null)} row={pilot} onSaved={onSaved} />
      <WorkerWaitlist />
      <CareLine row={rows.find(row => row.key === 'care_line_open')} onSaved={onSaved} />
    </section>
  );
};

export default LaunchSettings;
