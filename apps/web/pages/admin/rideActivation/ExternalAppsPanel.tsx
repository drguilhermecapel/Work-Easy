import { useEffect, useRef, useState } from 'react';
import ErrorAlert from '../../../components/ErrorAlert';
import { dangerButton, inputClass, linkClass, primaryButton } from '../../../components/admin/styles';
import { Field } from '../../../components/admin/ui';
import { isFuture, toInstant, useModeAction, whenSP } from '../../../components/mobility/modes/modeState';
import { formatCents } from '../../../lib/money';
import { APP_TIME_ZONE, formatDateBR } from '../../../lib/timezone';
import { useAsync } from '../../../lib/useAsync';
import { externalLinkProps } from '../../../platform/external';
import {
  adminExternalRideApps,
  setExternalRideApp,
  setExternalRideAppsEnabled,
  type AdminExternalApp,
  type AdminExternalApps,
  type ExternalEstimateParams,
} from '../../../services/rideExternal';
import type { ActivationOverview } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { TextInput, Toggle, type PanelProps } from './ui';

// "Outros aplicativos" (20261212090000): the list of other ride apps beside the WorkEasy network,
// in the deployed environment. Rehearsal: one administrator writes at once. Live: turning on, or
// entering reference values, is a four-eyes proposal with evidence and validity; turning off is
// immediate, with a reason. Nothing is read from those companies: the values are typed here, with
// their source and the day they were observed, and start empty.

const NAMES: Record<string, string> = { uber: 'Uber', '99': '99', indrive: 'inDrive' };
const alert = (text: string) => text && <p role="alert" className="text-sm text-red-700">{text}</p>;

/** Evidence and validity of the act: required where the change is a proposal. */
function useAct(fourEyes: boolean) {
  const [ref, setRef] = useState('');
  const [until, setUntil] = useState('');
  const instant = until ? toInstant(until) : null;
  return {
    ref: ref.trim(),
    instant,
    problem:
      fourEyes && !ref.trim()
        ? 'Informe a referência da evidência arquivada.'
        : (fourEyes || until) && !isFuture(instant)
          ? 'Informe uma validade futura.'
          : '',
    fields: (prefix: string) => (
      <>
        <TextInput id={prefix + '-evidencia'} label="Referência da evidência" value={ref} onChange={setRef} required={fourEyes}
          hint={fourEyes ? 'O parecer jurídico arquivado no repositório restrito.' : 'Opcional no ensaio.'} />
        <TextInput id={prefix + '-validade'} label="Validade (horário de São Paulo)" type="datetime-local" value={until} onChange={setUntil} required={fourEyes}
          hint={fourEyes ? 'Depois dela, conta como desligado.' : 'Opcional no ensaio.'} />
      </>
    ),
  };
}

function SwitchForm({ data, refresh }: { data: AdminExternalApps; refresh: () => void }) {
  const action = useModeAction(refresh);
  const act = useAct(data.four_eyes);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const on = data.switch.enabled;
  function submit() {
    const why = reason.trim();
    const blocked = on ? (why ? '' : 'Informe o motivo do desligamento.') : act.problem;
    setProblem(blocked);
    if (blocked) return;
    const input = { evidenceRef: on ? null : act.ref || null, validUntil: on ? null : act.instant, reason: on ? why : null };
    void action.run('switch:' + JSON.stringify([!on, input]), async (key) => {
      const result = await setExternalRideAppsEnabled(key, !on, input);
      setReason('');
      if (!result.applied) return `Proposta para ligar a lista enviada. ${PROPOSAL_NOTE}`;
      return on ? 'Lista de outros aplicativos desligada.' : 'Lista de outros aplicativos ligada neste ambiente.';
    });
  }
  return (
    <form aria-label="Chave de outros aplicativos" className="space-y-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {on ? <TextInput id="ext-chave-motivo" label="Motivo para desligar a lista" value={reason} onChange={setReason} max={300} required={false} /> : act.fields('ext-chave')}
      </div>
      <button type="submit" className={on ? dangerButton : primaryButton} disabled={action.busy} aria-busy={action.busy}>
        {on ? 'Desligar a lista' : data.four_eyes ? 'Propor ligar a lista' : 'Ligar a lista'}
      </button>
      {alert(problem)}
      {action.message}
    </form>
  );
}

const CENTS: [key: 'base_cents' | 'km_cents' | 'minute_cents' | 'minimum_cents', label: string, max: number, min: number][] = [
  ['base_cents', 'Valor inicial (centavos)', 100000, 0],
  ['km_cents', 'Valor por km (centavos)', 100000, 0],
  ['minute_cents', 'Valor por minuto (centavos)', 10000, 0],
  ['minimum_cents', 'Valor mínimo (centavos)', 100000, 1],
];
type Draft = Record<'base_cents' | 'km_cents' | 'minute_cents' | 'minimum_cents' | 'spread_bps' | 'source_url' | 'observed_at', string>;
const draftOf = (e: ExternalEstimateParams | null): Draft => ({
  base_cents: e ? String(e.base_cents) : '',
  km_cents: e ? String(e.km_cents) : '',
  minute_cents: e ? String(e.minute_cents) : '',
  minimum_cents: e ? String(e.minimum_cents) : '',
  spread_bps: String(e?.spread_bps ?? 1500),
  source_url: e?.source_url ?? '',
  observed_at: e?.observed_at ?? '',
});
const whole = (text: string, min: number, max: number) => {
  const n = /^\d{1,6}$/.test(text.trim()) ? Number(text.trim()) : NaN;
  return n >= min && n <= max ? n : null;
};
/** The reference values as the server takes them, or the sentence that says what is missing. */
function readEstimate(d: Draft): ExternalEstimateParams | string {
  const [base, km, minute, minimum] = CENTS.map(([key, , max, min]) => whole(d[key], min, max));
  const spread = whole(d.spread_bps, 0, 5000);
  if (base === null || km === null || minute === null || minimum === null)
    return 'Informe os quatro valores em centavos inteiros. O valor mínimo é de pelo menos 1 centavo.';
  if (spread === null) return 'Informe a margem da faixa entre 0 e 5000 pontos-base.';
  const source = d.source_url.trim();
  if (source.length > 300 || !/^https:\/\/\S+$/.test(source)) return 'Informe o endereço https da fonte dos valores.';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE }).format(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.observed_at) || d.observed_at > today) return 'Informe o dia em que os valores foram observados, até hoje.';
  return { base_cents: base, km_cents: km, minute_cents: minute, minimum_cents: minimum, spread_bps: spread, source_url: source, observed_at: d.observed_at };
}

function AppForm({ app, fourEyes, refresh }: { app: AdminExternalApp; fourEyes: boolean; refresh: () => void }) {
  const name = NAMES[app.code] ?? app.code;
  const id = 'ext-' + app.code;
  const action = useModeAction(refresh);
  const act = useAct(fourEyes);
  const canEstimate = app.code !== 'indrive';
  const [enabled, setEnabled] = useState(app.enabled);
  const [withEstimate, setWithEstimate] = useState(!!app.estimate);
  const [draft, setDraft] = useState(() => draftOf(app.estimate));
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  // Live: off and without values is the immediate stop; anything else is a proposal.
  const stop = !enabled && !(canEstimate && withEstimate);
  const proposal = fourEyes && !stop;
  function submit() {
    const estimate = canEstimate && withEstimate ? readEstimate(draft) : null;
    const why = reason.trim();
    const blocked = typeof estimate === 'string' ? estimate : !stop ? act.problem : fourEyes && !why ? 'Informe o motivo do desligamento.' : '';
    setProblem(blocked);
    if (blocked || typeof estimate === 'string') return;
    const input = { evidenceRef: stop ? null : act.ref || null, validUntil: stop ? null : act.instant, reason: why || null };
    void action.run(app.code + ':' + JSON.stringify([enabled, estimate, input]), async (key) => {
      const result = await setExternalRideApp(key, app.code, enabled, estimate, input);
      if (!result.applied) return `Proposta para ${name} enviada. ${PROPOSAL_NOTE}`;
      return stop ? `${name} desligado e sem valores de referência.` : `${name} atualizado neste ambiente.`;
    });
  }
  const e = app.estimate;
  const source = e && externalLinkProps(e.source_url);
  return (
    <section aria-labelledby={id} className="space-y-3 rounded-xl border border-gray-200 p-4">
      <h4 id={id} className="font-semibold text-gray-900">{name}</h4>
      <ul className="space-y-1 text-sm">
        <li>Situação: {app.enabled ? 'ligado' : 'desligado'} · {app.listed ? 'aparece para os passageiros quando a lista está ligada' : 'não aparece para os passageiros'}</li>
        <li>
          {!canEstimate
            ? 'Sem estimativa: o preço é combinado com o motorista no aplicativo.'
            : e
              ? `Valores de referência: inicial ${formatCents(e.base_cents)}, km ${formatCents(e.km_cents)}, minuto ${formatCents(e.minute_cents)}, mínimo ${formatCents(e.minimum_cents)}, margem de ${e.spread_bps / 100}% para cada lado, observados em ${formatDateBR(e.observed_at)}.`
              : 'Sem valores de referência: o cartão diz que não há estimativa.'}
          {source && <> <a className={linkClass} {...source}>Fonte dos valores</a></>}
        </li>
        {app.evidence_ref && <li>Evidência: {app.evidence_ref}{app.valid_until ? ` · validade ${whenSP(app.valid_until)}` : ''}</li>}
      </ul>
      <form aria-label={'Configurar ' + name} className="space-y-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <div className="flex flex-wrap gap-2">
          <Toggle label={'Mostrar ' + name + ' aos passageiros'} on={enabled} onChange={setEnabled} />
          {canEstimate && <Toggle label="Com estimativa da WorkEasy" on={withEstimate} onChange={setWithEstimate} />}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {canEstimate && withEstimate && <>
            {CENTS.map(([key, label, max, min]) => (
              <Field key={key} id={`${id}-${key}`} label={label}>
                <input id={`${id}-${key}`} type="number" inputMode="numeric" min={min} max={max} step={1} required className={inputClass}
                  value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
              </Field>
            ))}
            <Field id={id + '-margem'} label="Margem da faixa (pontos-base)" hint="1500 mostra de 15% abaixo a 15% acima do valor calculado.">
              <input id={id + '-margem'} type="number" inputMode="numeric" min={0} max={5000} step={1} required className={inputClass}
                value={draft.spread_bps} onChange={(event) => setDraft({ ...draft, spread_bps: event.target.value })} />
            </Field>
            <Field id={id + '-fonte'} label="Endereço da fonte dos valores" hint="A página pública em que os valores foram lidos, em https.">
              <input id={id + '-fonte'} type="url" maxLength={300} required className={inputClass}
                value={draft.source_url} onChange={(event) => setDraft({ ...draft, source_url: event.target.value })} />
            </Field>
            <Field id={id + '-observado'} label="Dia em que os valores foram observados">
              <input id={id + '-observado'} type="date" required className={inputClass}
                value={draft.observed_at} onChange={(event) => setDraft({ ...draft, observed_at: event.target.value })} />
            </Field>
          </>}
          {!stop && act.fields(id)}
          {(stop || !fourEyes) && <TextInput id={id + '-motivo'} label={stop ? 'Motivo para desligar ' + name : 'Motivo da alteração (opcional)'} value={reason} onChange={setReason} max={300} required={false} />}
        </div>
        <button type="submit" className={stop ? dangerButton : primaryButton} disabled={action.busy} aria-busy={action.busy}>
          {proposal ? 'Enviar proposta' : stop ? 'Desligar ' + name : 'Salvar ' + name}
        </button>
        {alert(problem)}
        {action.message}
      </form>
    </section>
  );
}

export default function ExternalAppsPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const state = useAsync(adminExternalRideApps, 'ride-external-apps');
  const data = state.data;
  // This list comes from its own function. It is read again after an action here, and whenever the
  // console reads its records again ("Atualizar" and its periodic refresh); the console's read that
  // follows an action here is not answered with a second read.
  const read = useRef(overview);
  const own = useRef(false);
  const again = state.reload;
  useEffect(() => {
    if (read.current === overview) return;
    read.current = overview;
    if (own.current) own.current = false;
    else again();
  }, [overview, again]);
  const refresh = () => {
    own.current = true;
    again();
    reload();
  };
  return (
    <div className="space-y-5">
      <h3 className="text-lg font-semibold text-gray-900">Outros aplicativos</h3>
      <p className="text-sm text-gray-700">
        Lista de outros aplicativos de corrida mostrada ao lado da rede WorkEasy. Nada é consultado nessas empresas: a faixa de preço de um
        cartão é uma estimativa da WorkEasy, calculada com a distância e o tempo do trajeto e com os valores de referência informados aqui,
        sempre com a fonte e o dia em que foram observados. Sem valores, o cartão diz que não há estimativa. Não há taxa, comissão nem
        pagamento. Ligar no ambiente real é decisão do responsável, depois da revisão jurídica.
      </p>
      <ErrorAlert error={state.error} />
      {!data && state.loading && <p role="status">Consultando a lista…</p>}
      {data && <>
        <section aria-labelledby="ext-chave" className="space-y-3">
          <h4 id="ext-chave" className="font-semibold text-gray-900">Chave da lista</h4>
          <ul className="space-y-1 text-sm">
            <li>Ambiente desta implantação: {data.environment === 'live' ? 'real' : 'ensaio'}</li>
            <li>Chave: {data.switch.enabled ? 'ligada' : 'desligada'}{data.switch.evidence_ref ? ` · evidência ${data.switch.evidence_ref}` : ''}{data.switch.valid_until ? ` · validade ${whenSP(data.switch.valid_until)}` : ''}</li>
            <li>Para os passageiros: {data.in_effect ? 'a lista aparece' : 'a lista não aparece'}{data.module_enabled ? (data.quote_enabled ? '' : ' (a cotação de corridas está desligada)') : ' (o módulo de corridas está desligado)'}</li>
            <li>Entrada direta (dois endereços quaisquer, sem a rede WorkEasy): {data.direct_in_effect ? 'aparece' : 'não aparece'}. Ela depende só desta chave e, no ambiente real, da validade.</li>
          </ul>
          <SwitchForm data={data} refresh={refresh} />
        </section>
        {data.apps.map((app) => <AppForm key={app.code} app={app} fourEyes={data.four_eyes} refresh={refresh} />)}
      </>}
    </div>
  );
}
