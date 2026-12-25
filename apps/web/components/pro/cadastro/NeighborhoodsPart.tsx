import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { meuCadastro } from '../../../copy/trabalho/meuCadastro';
import { districtLabel, searchDistricts } from '../../../lib/districtSearch';
import { AppError } from '../../../lib/errors';
import { useAsync } from '../../../lib/useAsync';
import { listNeighborhoods } from '../../../services/neighborhoods';
import { addMyNeighborhood, listMyNeighborhoodIds, removeMyNeighborhood } from '../../../services/providers';
import type { NeighborhoodRow } from '../../../services/types';
import ErrorAlert from '../../ErrorAlert';
import PageStatus from '../../PageStatus';
import ActionBar from '../../ui/ActionBar';
import Button from '../../ui/Button';
import FoldRow from '../../ui/FoldRow';
import { simpleInput, simpleLabel } from '../../ui/classes';
import { useProvider } from '../proContext';

const t = meuCadastro.bairros;

/** Where the person works: found by the name people use, or zone by zone. Each tap is saved by itself. */
const NeighborhoodsPart: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { provider } = useProvider();
  const data = useAsync(async () => {
    const [all, mine] = await Promise.all([listNeighborhoods(), listMyNeighborhoodIds(provider.id)]);
    return { all, mine: new Set(mine) };
  }, provider.id);
  // The taps of this visit, ahead of what was read when it opened: each one shows at once and goes back if it was not saved
  const [taps, setTaps] = useState<ReadonlyMap<string, { on: boolean; saving: boolean }>>(new Map());
  const [failed, setFailed] = useState<{ id: string; error: unknown } | null>(null);
  const why = useRef<HTMLDivElement>(null);
  // Next to the district that went back, but never under the bar at the bottom
  useEffect(() => {
    if (failed) why.current?.scrollIntoView?.({ block: 'center' });
  }, [failed]);
  const [text, setText] = useState('');
  // "Pronto" waits for what is being saved: a district that was not saved has to be said here
  const [leaving, setLeaving] = useState(false);
  const saving = [...taps.values()].some(tap => tap.saving);
  const leave = useEffectEvent(onDone);
  useEffect(() => {
    if (leaving && !saving) leave();
  }, [leaving, saving]);

  const zones = useMemo(() => {
    const all = data.data?.all ?? [];
    const names = [...new Set(all.map(item => item.zone))].sort((a, b) => (a ?? '').localeCompare(b ?? ''));
    return names.map(zone => ({ zone, items: all.filter(item => item.zone === zone) }));
  }, [data.data]);

  if (!data.data) {
    return data.error ? <ErrorAlert error={data.error} withAction onRetry={data.reload} /> : <PageStatus />;
  }
  const { all, mine } = data.data;
  const isOn = (id: string) => taps.get(id)?.on ?? mine.has(id);

  const toggle = async (id: string, on: boolean) => {
    const show = (tap: { on: boolean; saving: boolean }) => setTaps(prev => new Map(prev).set(id, tap));
    show({ on, saving: true });
    setFailed(null);
    // Who marks another one is not leaving any more
    setLeaving(false);
    try {
      await (on ? addMyNeighborhood : removeMyNeighborhood)(provider.id, id);
      show({ on, saving: false });
    } catch (error) {
      // An earlier answer was lost on the way: it had been saved
      const saved = on && error instanceof AppError && error.code === 'duplicate';
      show({ on: saved || !on, saving: false });
      if (saved) return;
      setFailed({ id, error });
      setLeaving(false);
    }
  };

  const row = (item: NeighborhoodRow, known?: string) => (
    <li key={item.id}>
      <label className="flex min-h-12 items-center gap-3 text-base text-gray-800">
        <input
          type="checkbox"
          className="h-6 w-6 shrink-0"
          checked={isOn(item.id)}
          // Disabled it would lose the focus, and the place in the list with it
          aria-disabled={taps.get(item.id)?.saving || undefined}
          onChange={event => {
            if (!taps.get(item.id)?.saving) void toggle(item.id, event.target.checked);
          }}
        />
        {districtLabel(item.name, known)}
      </label>
      {failed?.id === item.id && <div ref={why}><ErrorAlert error={failed.error} /></div>}
    </li>
  );
  const hits = searchDistricts(text, all);

  return (
    <>
      <p className="text-base text-gray-700">{t.texto}</p>
      <p role="status" className="text-base font-semibold text-gray-800">{t.marcados(all.filter(item => isOn(item.id)).length)}</p>
      <div>
        <label htmlFor="cad-bairro" className={simpleLabel}>{t.procurar}</label>
        <input
          id="cad-bairro"
          type="search"
          autoComplete="off"
          className={simpleInput}
          placeholder={t.exemplo}
          value={text}
          onChange={event => setText(event.target.value)}
        />
      </div>
      {text.trim() ? (
        hits.length > 0 ? <ul>{hits.map(hit => row(hit.district, hit.known))}</ul> : <p role="status" className="text-base text-gray-700">{t.naoAchamos}</p>
      ) : (
        <div className="-mx-4 divide-y divide-gray-100 border-t border-gray-100">
          {zones.map(({ zone, items }) => (
            <FoldRow
              key={zone}
              title={
                <>
                  {t.zona(zone)}
                  <span className="block font-normal text-gray-600">{t.resumo(items.filter(item => isOn(item.id)).map(item => item.name), items.length)}</span>
                </>
              }
            >
              <ul className="px-4 pb-4">{items.map(item => row(item))}</ul>
            </FoldRow>
          ))}
        </div>
      )}
      <ActionBar className="-mb-4 rounded-b-2xl">
        <Button variant="simple" disabled={leaving && saving} onClick={() => (saving ? setLeaving(true) : onDone())}>
          {leaving && saving ? meuCadastro.nome.salvando : t.pronto}
        </Button>
      </ActionBar>
    </>
  );
};

export default NeighborhoodsPart;
