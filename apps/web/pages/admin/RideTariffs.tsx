import { useId, useState, type FormEvent } from 'react';
import { ConfirmForm } from '../../components/admin/ConfirmAction';
import { formatDateTime } from '../../components/admin/format';
import { inputClass } from '../../components/admin/styles';
import { Card, Field } from '../../components/admin/ui';
import ErrorAlert from '../../components/ErrorAlert';
import FieldError from '../../components/FieldError';
import { isFuture, toInstant, useModeAction, usePoll } from '../../components/mobility/modes/modeState';
import Button from '../../components/ui/Button';
import Chips from '../../components/ui/Chips';
import { simpleScope } from '../../components/ui/simpleScope';
import { tarifas as t } from '../../copy/admin/tarifas';
import { formatCents } from '../../lib/money';
import { saoPauloDateTime, todayInSaoPaulo } from '../../lib/timezone';
import { addDays, centsToInput, parseReaisToCents } from '../../services/proFormat';
import { liveOf, rideActivation } from '../../services/rideActivation';
import { exampleFare, isBigChange, isPriceDomain, pricesOf, tariffBefore, type ClassSurcharge, type RidePrices, type RideTariff, type WaitRule } from '../../services/rideTariffs';
import { Pending } from './rideActivation/ProposalsPanel';
import { Money } from './rideRegistryUi';
import RideWaitRules from './RideWaitRules';

// /admin/corridas/tarifas (plan DM-12): what a ride costs, with a start ahead, a reason and two administrators. The
// proposals are those of the release console; this page only speaks of prices.

type Reload = { reload: () => void };
const VALUES = ['base_cents', 'km_cents', 'minute_cents', 'minimum_cents'] as const;
/** The server refuses a price that starts in less than 10 minutes. */
const inTime = (instant: string) => isFuture(new Date(Date.parse(instant) - 10 * 60_000).toISOString());
const commission = (bps: number) => (bps ? t.comissao.sim : t.comissao.nao);

function Prices({ prices }: { prices: RidePrices }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-base">
      {VALUES.map(f => <div key={f} className="contents"><dt className="text-gray-700">{t.campos[f]}</dt><dd className="text-right font-semibold text-gray-900">{formatCents(prices[f])}</dd></div>)}
      <dt className="text-gray-700">{t.campos.commission_bps}</dt><dd className="text-right font-semibold text-gray-900">{commission(prices.commission_bps)}</dd>
      <dt className="border-t border-gray-200 pt-1 text-gray-700">{t.exemplo}</dt><dd className="border-t border-gray-200 pt-1 text-right font-bold text-gray-900">{formatCents(exampleFare(prices))}</dd>
    </dl>
  );
}

function Scheduled({ tariff, reload }: Reload & { tariff: RideTariff }) {
  const [key, setKey] = useState<string | null>(null);
  const when = formatDateTime(tariff.valid_from);
  return (
    <Card className="space-y-3">
      <h3 className="text-base font-bold text-gray-900">{t.comeca(when)}</h3>
      <Prices prices={tariff} />
      {key
        ? <ConfirmForm title={t.cancelarTitulo(when)} description={t.cancelarTexto} reason="required" reasonLabel={t.cancelarMotivo} confirmLabel={t.cancelar} tone="danger"
            onCancel={() => setKey(null)} onConfirm={async reason => { await rideActivation.disable('tariff', { valid_from: tariff.valid_from }, reason, key); reload(); }} />
        : <Button variant="secondary" onClick={() => setKey(crypto.randomUUID())}>{t.cancelar}</Button>}
    </Card>
  );
}

/** "+12%", "-5%" or that nothing changes. */
const variation = (from: number, to: number) => {
  const percent = Math.round((100 * (to - from)) / from);
  return from === to ? t.igual : `${percent > 0 ? '+' : ''}${percent}%`;
};

function NewPrice({ list, reload }: Reload & { list: RideTariff[] }) {
  const id = useId();
  const action = useModeAction(reload);
  const [text, setText] = useState(() => VALUES.map(f => (list[0] ? centsToInput(list[0][f]) : '')));
  const [bps, setBps] = useState(() => String(list[0]?.commission_bps ?? 1000));
  const [start, setStart] = useState('');
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [problem, setProblem] = useState('');
  const cents = text.map(parseReaisToCents);
  const next: RidePrices | null = cents.some(c => c === null) || !cents[3] ? null
    : { base_cents: cents[0]!, km_cents: cents[1]!, minute_cents: cents[2]!, minimum_cents: cents[3], commission_bps: Number(bps) };
  const instant = toInstant(start);
  const before = tariffBefore(list, instant);
  const big = !!next && !!before && isBigChange(before, next);
  // What was checked is this set of numbers, not the next one
  const change = (fn: () => void) => { fn(); setChecked(false); };

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = !next ? t.erros.valores : !instant || !inTime(instant) ? t.erros.inicio
      : !reason.trim() ? t.erros.motivo : big && !checked ? t.erros.grande : '';
    setProblem(found);
    if (found || !next || !instant) return;
    const input = { domain: 'tariff', target: { valid_from: instant }, payload: pricesOf(next), evidenceRef: reason.trim(), validUntil: instant };
    void action.run(JSON.stringify(input), async key => {
      await rideActivation.propose(input, key);
      setStart('');
      setReason('');
      setChecked(false);
      return t.enviada;
    });
  }
  return (
    <form aria-labelledby={id} className="space-y-4" onSubmit={submit} noValidate>
      <h2 id={id} className="text-lg font-bold text-gray-900">{t.novo}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {VALUES.map((f, i) => <Money key={f} id={`${id}-${f}`} label={t.campos[f]} value={text[i]} onChange={v => change(() => setText(text.map((old, at) => (at === i ? v : old))))} />)}
      </div>
      <Chips legend={t.campos.commission_bps} options={[{ value: '1000', label: t.comissao.sim }, { value: '0', label: t.comissao.nao }]} value={bps} onChange={v => change(() => setBps(v))} />
      <Field id={`${id}-inicio`} label={t.inicio} hint={t.inicioDica}>
        <input id={`${id}-inicio`} type="datetime-local" className={inputClass} required value={start} onChange={e => change(() => setStart(e.target.value))} />
      </Field>
      <Field id={`${id}-motivo`} label={t.motivo} hint={t.motivoDica}>
        <input id={`${id}-motivo`} type="text" className={inputClass} required maxLength={160} value={reason} onChange={e => setReason(e.target.value)} />
      </Field>
      {next && <p role="status" className="rounded-xl bg-gray-50 p-3 text-base font-semibold text-gray-900">
        {before ? t.previa(formatCents(exampleFare(before)), formatCents(exampleFare(next)), variation(exampleFare(before), exampleFare(next))) : t.previaPrimeira(formatCents(exampleFare(next)))}
      </p>}
      {big && <label className="flex min-h-11 items-start gap-3 rounded-xl bg-amber-50 p-3 text-base text-amber-900">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={checked} onChange={e => setChecked(e.target.checked)} />{t.grande}
      </label>}
      {problem && <FieldError id={`${id}-erro`}>{problem}</FieldError>}
      <Button type="submit" disabled={action.busy} aria-busy={action.busy}>{t.enviar}</Button>
      {action.message}
    </form>
  );
}

function Surcharge({ item, reload }: Reload & { item: ClassSurcharge }) {
  const id = useId();
  const action = useModeAction(reload);
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const name = t.classe(item.label, item.area);
  function submit(event: FormEvent) {
    event.preventDefault();
    const cents = parseReaisToCents(text);
    const found = cents === null ? t.erros.adicional : !reason.trim() ? t.erros.motivo : '';
    setProblem(found);
    if (found || cents === null) return;
    // The console asks for an end; an amount has none, so any day after the 72 hours of the proposal serves
    const validUntil = saoPauloDateTime(addDays(todayInSaoPaulo(), 30), '12:00')!.toISOString();
    const input = { domain: 'class_surcharge', target: { area: item.area, code: item.code }, payload: { surcharge_cents: cents }, evidenceRef: reason.trim(), validUntil };
    void action.run(JSON.stringify(input), async key => {
      await rideActivation.propose(input, key);
      setText('');
      setReason('');
      return t.enviada;
    });
  }
  return (
    <form aria-labelledby={id} className="space-y-3 border-t border-gray-200 pt-4" onSubmit={submit} noValidate>
      <h3 id={id} className="text-base font-bold text-gray-900">{name}</h3>
      <p className="text-base text-gray-700">{t.classeHoje(formatCents(item.surcharge_cents))}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Money id={`${id}-valor`} label={t.adicional} value={text} onChange={setText} />
        <Field id={`${id}-motivo`} label={t.motivo} hint={t.motivoDica}>
          <input id={`${id}-motivo`} type="text" className={inputClass} required maxLength={160} value={reason} onChange={e => setReason(e.target.value)} />
        </Field>
      </div>
      {problem && <FieldError id={`${id}-erro`}>{problem}</FieldError>}
      <Button type="submit" variant="secondary" disabled={action.busy} aria-busy={action.busy}>{t.enviar}</Button>
      {action.message}
    </form>
  );
}

function History({ list }: { list: RideTariff[] }) {
  return (
    <section aria-labelledby="tarifas-historico" className="space-y-2">
      <h2 id="tarifas-historico" className="text-lg font-bold text-gray-900">{t.historico}</h2>
      <ul className="space-y-2">
        {list.map(v => (
          <li key={v.valid_from}><details className="rounded-xl border border-gray-200 bg-white px-4">
            <summary className="min-h-11 cursor-pointer py-3 text-base font-semibold text-gray-900">{t.historicoLinha(formatDateTime(v.valid_from), formatCents(v.example_cents))}</summary>
            <div className="space-y-2 pb-4 text-base text-gray-700">
              <Prices prices={v} />
              {v.reason ? <><p>{t.porque(v.reason)}</p><p>{t.quem(v.proposer_label ?? t.alguem, v.approver_label ?? t.alguem)}</p></> : <p>{t.semAutor}</p>}
            </div>
          </details></li>
        ))}
      </ul>
    </section>
  );
}

export default function RideTariffs() {
  const { data, error, loading, reload } = usePoll(rideActivation.overview, 'ride-activation', 20_000);
  const list = data && liveOf<RideTariff[]>(data, 'tariff');
  const classes = (data && liveOf<ClassSurcharge[]>(data, 'class_surcharge')) || [];
  const waits = (data && liveOf<WaitRule[]>(data, 'cancellation_rule')) || [];
  const now = list?.find(v => v.started);
  const ahead = list?.filter(v => !v.started) ?? [];
  const pending = data?.pending.filter(p => isPriceDomain(p.domain)) ?? [];
  return (
    <main className={`space-y-6 ${simpleScope}`}>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-gray-900">{t.titulo}</h1>
        <p className="text-base text-gray-700">{t.intro}</p>
      </div>
      <ErrorAlert error={error} />
      {!data && loading && <p role="status">{t.carregando}</p>}
      {data && !list && <p className="text-base text-gray-700">{t.semDado}</p>}
      {data && list && <>
        {data.environment !== 'live' && <p className="text-base text-gray-700">{t.ensaio}</p>}
        {data.active_admins < 2 && <p className="rounded-xl bg-amber-50 p-3 text-base font-semibold text-amber-900">{t.sozinho}</p>}
        {pending.length > 0 && <section aria-labelledby="tarifas-pendentes" className="space-y-3">
          <h2 id="tarifas-pendentes" className="text-lg font-bold text-gray-900">{t.esperando}</h2>
          {pending.map(p => <Pending key={p.id} proposal={p} reload={reload} />)}
        </section>}
        <section aria-labelledby="tarifas-hoje" className="space-y-3">
          <h2 id="tarifas-hoje" className="text-lg font-bold text-gray-900">{t.atual}</h2>
          <Card className="space-y-3">
            {now ? <><p className="text-base text-gray-700">{t.desde(formatDateTime(now.valid_from))}</p><Prices prices={now} /></> : <p className="text-base text-gray-700">{t.semPreco}</p>}
          </Card>
        </section>
        {ahead.length > 0 && <section aria-labelledby="tarifas-marcadas" className="space-y-3">
          <h2 id="tarifas-marcadas" className="text-lg font-bold text-gray-900">{t.marcados}</h2>
          {ahead.map(v => <Scheduled key={v.valid_from} tariff={v} reload={reload} />)}
        </section>}
        <Card><NewPrice key={list[0]?.valid_from ?? 'primeiro'} list={list} reload={reload} /></Card>
        <Card className="space-y-4">
          <h2 className="text-lg font-bold text-gray-900">{t.classes}</h2>
          <p className="text-base text-gray-700">{classes.length ? t.classesIntro : t.semClasses}</p>
          {classes.map(c => <Surcharge key={c.area + c.code} item={c} reload={reload} />)}
        </Card>
        {waits.length > 0 && <Card className="space-y-4"><RideWaitRules rules={waits} reload={reload} /></Card>}
        {list.length > 0 && <History list={list} />}
      </>}
    </main>
  );
}
