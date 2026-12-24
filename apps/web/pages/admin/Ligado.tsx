import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatDateTime } from '../../components/admin/format';
import SwitchRow from '../../components/admin/SwitchRow';
import { Badge } from '../../components/admin/ui';
import ErrorAlert from '../../components/ErrorAlert';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { LEGAL_DOCS, legalInForce } from '../../config/legal';
import { validade } from '../../copy/admin/hoje';
import { chaves, ligado as t, type GrupoChave } from '../../copy/admin/ligado';
import { useAsync } from '../../lib/useAsync';
import { CHANNELS, formatUsdMicros, getAiUsage, getSwitchboard, VALIDITY_WARNING_DAYS, type Switchboard } from '../../services/admin';

// "O que está ligado" (plan FD-12): the owner answers alone what is on, what each thing does, who changed it and
// what ends soon. Everything comes from one administrator-only read (admin_switchboard).

const good = 'bg-green-100 text-green-800';
const quiet = 'bg-gray-100 text-gray-700';
const warn = 'bg-amber-100 text-amber-800';

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return <section id={id} aria-labelledby={`${id}-titulo`} className="space-y-2 scroll-mt-20">
    <h2 id={`${id}-titulo`} className="text-lg font-bold text-gray-900">{title}</h2>
    {intro && <p className="text-base text-gray-600">{intro}</p>}
    {children}
  </section>;
}
const List = ({ children }: { children: ReactNode }) =>
  <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">{children}</ul>;
/** Name, badge and an optional detail. */
const Line = ({ name, badge, tone, detail }: { name: string; badge: string; tone: string; detail?: string }) =>
  <li className="p-4 text-base">
    <span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-gray-900">{name}</span> <Badge className={tone}>{badge}</Badge></span>
    {detail && <span className="block text-gray-600">{detail}</span>}
  </li>;

function Validities({ rows }: { rows: Switchboard['validities'] }) {
  const v = t.validades;
  return <Section id="validades" title={v.titulo} intro={v.intro}>
    {rows.length === 0 ? <p className="text-base text-gray-700">{v.nenhuma}</p> : <List>{rows.map(row =>
      <Line key={row.item} name={row.label} detail={v.linha(formatDate(row.due_at))}
        badge={row.days_left < 0 ? validade.acabou(-row.days_left) : validade.faltam(row.days_left)}
        tone={row.days_left <= VALIDITY_WARNING_DAYS ? warn : quiet} />)}</List>}
  </Section>;
}

function Channels({ rows }: { rows: Switchboard['channels'] }) {
  const c = t.canais;
  return <Section id="canais" title={c.titulo} intro={c.intro}>
    <List>{CHANNELS.map(channel => {
      const row = rows.find(r => r.channel === channel);
      return <Line key={channel} name={c.nomes[channel]} badge={!row ? c.semNoticia : row.configured ? c.sim : c.nao}
        tone={row?.configured ? good : quiet} detail={row && c.conferido(formatDateTime(row.reported_at))} />;
    })}</List>
  </Section>;
}

function Rides({ rides }: { rides: Switchboard['rides'] }) {
  const c = t.corridas;
  return <Section id="liberacoes" title={c.titulo} intro={c.intro}>
    <p className="text-base text-gray-700">{rides.environment === 'live' ? c.real : c.teste}</p>
    <List>
      {rides.signals.map(s => <Line key={s.signal} name={c.sinais[s.signal]} badge={s.enabled ? t.estado.ligada : t.estado.desligada}
        tone={s.enabled ? good : quiet} detail={s.enabled && s.valid_until ? t.validades.linha(formatDate(s.valid_until)) : undefined} />)}
      {rides.domains.filter(d => d.domain !== 'signal').map(d => <Line key={d.domain} name={d.label}
        badge={d.active === null ? c.semConta : c.ativos(d.active)} tone={d.active ? good : quiet}
        detail={d.pending > 0 ? c.esperando(d.pending) : undefined} />)}
    </List>
    <Link to="/admin/corridas/liberacao" className="inline-flex min-h-11 items-center text-base font-semibold text-primary underline">{c.abrir}</Link>
  </Section>;
}

function Legal() {
  const c = t.legais;
  const inForce = legalInForce();
  return <Section id="legais" title={c.titulo}>
    <List>{LEGAL_DOCS.map(doc => <Line key={doc.id} name={doc.title} badge={inForce ? c.vigentes : c.rascunho}
      tone={inForce ? good : warn} detail={c.versao(doc.version)} />)}</List>
  </Section>;
}

/** Plan FD-14: what the assistants spent, beside the switches that control it. */
function AiSpending() {
  const usage = useAsync(getAiUsage, 'admin-ai-usage');
  if (!usage.data) return usage.error ? <ErrorAlert error={usage.error} /> : null;
  const { calls, spent_usd_micros: spent, limit_usd_micros: limit } = usage.data;
  return <p className="text-base font-medium text-gray-800">{t.gastoIa(formatUsdMicros(spent), formatUsdMicros(limit), calls)}</p>;
}

const ORDER = Object.keys(t.grupos) as GrupoChave[];
const KEY_ORDER = Object.keys(chaves);

function Settings({ board, reload }: { board: Switchboard; reload: () => void }) {
  const known = board.settings.filter(row => chaves[row.key]).sort((a, b) => KEY_ORDER.indexOf(a.key) - KEY_ORDER.indexOf(b.key));
  const unknown = board.settings.filter(row => !chaves[row.key]);
  const rows = (list: Switchboard['settings']) => <List>{list.map(row => <SwitchRow key={row.key} row={row} onSaved={reload} />)}</List>;
  return <>
    {ORDER.map(group => {
      const list = known.filter(row => chaves[row.key].grupo === group);
      return list.length > 0 && <Section key={group} id={`grupo-${group}`} title={t.grupos[group]}
        intro={group === 'semEfeito' ? t.semEfeitoIntro : group === 'ia' ? t.ia(board.ai_pilot_accounts) : undefined}>
        {group === 'ia' && <AiSpending key={JSON.stringify(list.map(row => row.value))} />}
        {rows(list)}
      </Section>;
    })}
    {unknown.length > 0 && <Section id="outras" title={t.outras} intro={t.outrasIntro}>{rows(unknown)}</Section>}
  </>;
}

export default function Ligado() {
  const board = useAsync(getSwitchboard, 'admin-switchboard');
  return <div className="max-w-2xl space-y-6">
    <header className="space-y-1">
      <h1 className="text-2xl font-bold text-gray-900">{t.titulo}</h1>
      <p className="text-base text-gray-600">{t.intro}</p>
    </header>
    {board.loading && !board.data ? <Loading label={t.carregando} lines={6} />
      : board.error || !board.data ? <div className="space-y-3">
        <ErrorAlert error={board.error} />
        <Button type="button" variant="simple" onClick={board.reload}>{t.tentarDeNovo}</Button>
      </div>
      : <>
        <Validities rows={board.data.validities} />
        <Settings board={board.data} reload={board.reload} />
        <Channels rows={board.data.channels} />
        <Rides rides={board.data.rides} />
        <Legal />
      </>}
  </div>;
}
