import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { chaves, ligado as t, type TextoChave } from '../../copy/admin/ligado';
import { JOURNEYS } from '../../config/features';
import type { Json } from '../../lib/database.types';
import { formatUsdMicros, getSwitchboard, saveSetting, type SwitchboardSetting } from '../../services/admin';
import Select from '../ui/Select';
import { ActionButton, ConfirmForm } from './ConfirmAction';
import { formatDateTime } from './format';
import { Badge } from './ui';

// One line of "O que está ligado" (plan FD-12): what it is, what is true now, who changed it and, when the change
// belongs here, the change itself. Nothing is stored without a confirmation.

/** Settings with a number changed here, by a short list of answers (plans FD-12 and FD-14). */
const NUMBERS: Record<string, { values: readonly number[]; label: (value: number) => string }> = {
  provider_review_sla_days: { values: Array.from({ length: 10 }, (_, i) => i + 1), label: t.dias },
  ai_pilot_percent: { values: [0, 5, 10, 25, 50, 100], label: t.contas },
  ai_pilot_daily_usd_micros: { values: [0, 250_000, 500_000, 1_000_000, 2_000_000], label: value => t.porDia(formatUsdMicros(value)) },
};

const objectOf = (value: Json): Record<string, Json | undefined> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};

const shown = (key: string, value: Json): string => {
  if (key === 'web_push_public_key') return value ? t.gerada : t.naoGerada;
  if (NUMBERS[key] && typeof value === 'number') return NUMBERS[key].label(value);
  if (Array.isArray(value)) return value.length ? value.join(', ') : key === 'pilot_neighborhoods' ? t.todosBairros : t.vazio;
  if (value === null || value === '') return t.vazio;
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
};

/** A short list of answers; choosing another one opens the confirmation. */
function Choice({ title, options, value, onSave }: {
  title: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  value: string;
  onSave: (value: string) => Promise<void>;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const label = (wanted: string) => options.find(option => option.value === wanted)?.label ?? wanted;
  return <div className="space-y-3">
    <Select label={title} options={options} value={picked ?? value} onChange={next => setPicked(next === value ? null : next)} />
    {picked !== null && <ConfirmForm
      key={picked}
      title={t.mudar(title)}
      description={<p>{t.mudarDePara(label(value), label(picked))}</p>}
      reason="none"
      confirmLabel={t.confirmar}
      onConfirm={async () => {
        await onSave(picked);
        setPicked(null);
      }}
      onCancel={() => setPicked(null)}
    />}
  </div>;
}

/** Turning on shows the warning and, when it depends on someone outside, asks for the words that say so. */
function Toggle({ title, on, text, onSave }: { title: string; on: boolean; text: TextoChave; onSave: (value: boolean) => Promise<void> }) {
  return on
    ? <ActionButton key="on" label={t.desligar(title)} title={t.desligar(title)} description={text.desligada && <p>{text.desligada}</p>}
      reason="none" confirmLabel={t.confirmarDesligar} onConfirm={() => onSave(false)} />
    : <ActionButton key="off" label={t.ligar(title)} title={t.ligar(title)}
      description={<>{text.ligada && <p>{text.ligada}</p>}{text.cuidado && <p className="font-medium text-amber-800">{text.cuidado}</p>}</>}
      reason="none" phrase={text.frase} confirmLabel={t.confirmarLigar} onConfirm={() => onSave(true)} />;
}

function Control({ row, text, onSaved }: { row: SwitchboardSetting; text: TextoChave; onSaved: () => void }) {
  const save = async (value: Json) => {
    await saveSetting(row.key, value);
    onSaved();
  };
  // One value may hold several answers. Each goes after the one before it and on top of what is stored by then: with
  // two confirmed in a row, the second would undo the first, which this screen does not show yet
  const queue = useRef<Promise<void>>(Promise.resolve());
  const savePart = (part: Record<string, Json>) => {
    const mine = queue.current.then(async () => {
      const stored = (await getSwitchboard()).settings.find(setting => setting.key === row.key) ?? row;
      await save({ ...objectOf(stored.value), ...part });
    });
    queue.current = mine.catch(() => undefined);
    return mine;
  };
  const now = objectOf(row.value);
  if (row.key === 'ui_journeys') {
    const options = Object.entries(t.modos).map(([value, label]) => ({ value, label }));
    return <div className="space-y-4">{JOURNEYS.map(journey => {
      const mode = typeof now[journey] === 'string' ? now[journey] as string : 'off';
      return <Choice key={`${journey}:${mode}`} title={t.caminhos[journey]} options={options} value={mode}
        onSave={value => savePart({ [journey]: value })} />;
    })}</div>;
  }
  if (NUMBERS[row.key]) {
    const { values, label } = NUMBERS[row.key];
    // A value stored by hand, out of the list, is still shown as it is
    const all = typeof row.value === 'number' && !values.includes(row.value) ? [...values, row.value].sort((a, b) => a - b) : values;
    const options = all.map(value => ({ value: String(value), label: label(value) }));
    return <Choice key={String(row.value)} title={text.titulo} options={options} value={String(row.value)} onSave={value => save(Number(value))} />;
  }
  if (row.key === 'ride_address') {
    return <ul className="space-y-3">{(Object.keys(t.ajudasEndereco) as Array<keyof typeof t.ajudasEndereco>).map(flag => {
      const on = now[flag] === true;
      return <li key={flag} className="space-y-2">
        <p><State on={on} /> <span className="ml-1">{t.ajudasEndereco[flag]}</span></p>
        <Toggle title={t.ajudasEndereco[flag]} on={on} text={text} onSave={value => savePart({ [flag]: value })} />
      </li>;
    })}</ul>;
  }
  return <Toggle title={text.titulo} on={row.value === true} text={text} onSave={save} />;
}

function State({ on }: { on: boolean }) {
  return <Badge className={on ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'}>{on ? t.estado.ligada : t.estado.desligada}</Badge>;
}

export default function SwitchRow({ row, onSaved }: { row: SwitchboardSetting; onSaved: () => void }) {
  const text = chaves[row.key];
  const isSwitch = typeof row.value === 'boolean';
  const composed = row.key === 'ui_journeys' || row.key === 'ride_address';
  const when = formatDateTime(row.changed_at);
  return <li className="space-y-2 p-4 text-base">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="font-bold text-gray-900 break-words">{text?.titulo ?? row.key}</h3>
      {isSwitch && <State on={row.value === true} />}
      {!row.has_effect && <Badge className="bg-amber-100 text-amber-800">{t.estado.semEfeito}</Badge>}
    </div>
    {text && <p className="text-gray-700">{isSwitch ? (row.value === true ? text.ligada : text.desligada) : text.efeito}</p>}
    {!isSwitch && !composed && <p className="break-words text-gray-700">{t.valor}: <strong>{shown(row.key, row.value)}</strong></p>}
    {!row.has_effect && text?.cuidado && <p className="text-gray-700">{text.cuidado}</p>}
    <p className="text-sm text-gray-600">{!when ? t.nuncaMudou : row.changed_by ? t.mudouPor(row.changed_by, when) : t.mudouSemNome(when)}</p>
    {text?.onde === 'aqui' && row.has_effect && <Control row={row} text={text} onSaved={onSaved} />}
    {text?.onde === 'configuracoes' && <Link to="/admin/configuracoes" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
      {t.mudarEmConfiguracoes}<span className="sr-only">: {text.titulo}</span>
    </Link>}
  </li>;
}
