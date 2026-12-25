import React, { Suspense, lazy, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, BellPlus, CheckCircle2, ChevronDown, Circle, MessageCircle, Star } from 'lucide-react';
import Avatar from '../Avatar';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import Chips from '../ui/Chips';
import ConfirmDialog from '../ui/ConfirmDialog';
import LiveStatus from '../ui/LiveStatus';
import CallNowStatus from './CallNowStatus';
import { simpleInput, simpleLabel } from '../ui/classes';
import { features } from '../../config/features';
import { pedidoVivo as t } from '../../copy/cliente/pedidoVivo';
import { pedido } from '../../copy/cliente/pedido';
import { todayInSaoPaulo } from '../../lib/timezone';
import { externalLinkProps } from '../../platform/external';
import { conciergeLink } from '../../pages/cliente/concierge';
import { formatDate } from '../../pages/cliente/labels';
import { EMPTY_GUIDED, whenText } from '../../pages/cliente/pedidoGuiadoModel';
import {
  WANTED_PERIODS,
  cancelRequest,
  joinWaitlist,
  renotifyRequest,
  updateRequest,
  type RequestLiveStatus as LiveAnswer,
  type Responder,
  type WantedPeriod,
} from '../../services/requests';
import type { RequestRow } from '../../services/types';

// Plan SC-06: what the client sees while waiting, behind ui_journeys.cliente. The screen rereads itself
// (lib/useLiveReload.ts); this block only draws the answer of request_live_status and the actions on the request.

const PushOptIn = lazy(() => import('../avisos/PushOptIn'));

interface Props {
  request: RequestRow;
  live: LiveAnswer | null;
  occupationName: string;
  neighborhoodName: string;
  userId: string | null;
  /** When the data was read: the reference for "a day without an answer". */
  loadedAt: number;
  /** Plan SC-12: the request was made to call now and the call did not go out. */
  callMissed?: boolean;
  onChanged: () => void;
}

/** After this wait without an answer, the way to a person shows up. */
const HELP_AFTER_MS = 2 * 60 * 60_000;

const Step: React.FC<{ done: boolean; children: React.ReactNode }> = ({ done, children }) => (
  <li className="flex items-center gap-3 text-base">
    {done ? (
      <CheckCircle2 size={22} className="shrink-0 text-green-600" aria-hidden="true" />
    ) : (
      <Circle size={22} className="shrink-0 text-gray-300" aria-hidden="true" />
    )}
    <span className={done ? 'font-medium text-gray-800' : 'text-gray-600'}>{children}</span>
  </li>
);

const HumanHelp: React.FC<{ occupationName: string; neighborhoodName: string }> = ({ occupationName, neighborhoodName }) => {
  const number = features.conciergeWhatsApp;
  if (!number) return null;
  return (
    <a
      {...externalLinkProps(conciergeLink(number, t.pessoaMensagem(occupationName, neighborhoodName)))}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-base font-semibold text-gray-700 hover:bg-gray-50"
    >
      <MessageCircle size={18} aria-hidden="true" /> {t.pessoa}
    </a>
  );
};

const EditForm: React.FC<{ request: RequestRow; locked: boolean; onDone: (saved: boolean) => void }> = ({ request, locked, onDone }) => {
  const today = todayInSaoPaulo();
  const [description, setDescription] = useState(request.description);
  const [day, setDay] = useState(request.wanted_day && request.wanted_day >= today ? request.wanted_day : '');
  const [period, setPeriod] = useState<WantedPeriod>(
    (WANTED_PERIODS as readonly string[]).includes(request.wanted_period ?? '') ? (request.wanted_period as WantedPeriod) : 'qualquer',
  );
  const [urgent, setUrgent] = useState(request.urgent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await updateRequest(request.id, {
        ...(locked ? {} : { description }),
        urgent,
        ...(day
          ? { wantedDay: day, wantedPeriod: period, preferredDates: whenText({ ...EMPTY_GUIDED, when: 'day', day, period }, today) }
          : {}),
      });
      onDone(true);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className="space-y-4 border-t border-gray-100 pt-4">
      <h3 className="text-lg font-bold text-gray-800">{t.editarTitulo}</h3>
      <div>
        <label htmlFor={`editar-${request.id}-descricao`} className={simpleLabel}>
          {t.descricao}
        </label>
        <textarea
          id={`editar-${request.id}-descricao`}
          className={`${simpleInput} min-h-24 disabled:bg-gray-50 disabled:text-gray-500`}
          maxLength={2000}
          disabled={locked}
          aria-describedby={locked ? `editar-${request.id}-travada` : undefined}
          value={description}
          onChange={e => setDescription(e.target.value)}
        />
        {locked && (
          <p id={`editar-${request.id}-travada`} className="mt-1 text-sm text-gray-600">
            {t.descricaoTravada}
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`editar-${request.id}-dia`} className={simpleLabel}>
          {t.dia}
        </label>
        <input id={`editar-${request.id}-dia`} type="date" min={today} className={simpleInput} value={day} onChange={e => setDay(e.target.value)} />
      </div>
      {day && (
        <Chips
          legend={t.periodo}
          options={WANTED_PERIODS.map(value => ({ value, label: pedido.periodos[value] }))}
          value={period}
          onChange={value => setPeriod(value as WantedPeriod)}
        />
      )}
      <label className="flex min-h-12 items-center gap-3 text-base text-gray-800">
        <input type="checkbox" className="h-5 w-5" checked={urgent} onChange={e => setUrgent(e.target.checked)} />
        {t.urgente}
      </label>
      <ErrorAlert error={error} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="submit" variant="simple" disabled={busy}>
          {busy ? t.salvando : t.salvar}
        </Button>
        <Button variant="simpleSecondary" disabled={busy} onClick={() => onDone(false)}>
          {t.voltar}
        </Button>
      </div>
    </form>
  );
};

/** What the card of someone who answered adds: first name, neighborhood, what the team checked and the rating. */
export const ResponderInfo: React.FC<{ responder: Responder | undefined; fallbackName: string; slug: string | null }> = ({
  responder,
  fallbackName,
  slug,
}) => {
  const name = responder?.first_name || fallbackName;
  return (
    <div className="flex items-start gap-3">
      <Avatar name={name} className="h-12 w-12 shrink-0 text-base" />
      <div className="min-w-0 space-y-1">
        <p className="text-base font-bold text-gray-900">
          {name}
          {responder?.neighborhood && <span className="font-normal text-gray-600"> · {responder.neighborhood}</span>}
        </p>
        {responder?.approved_at && (
          <p className="flex items-center gap-1 text-sm text-gray-700">
            <BadgeCheck size={16} className="shrink-0 text-green-600" aria-hidden="true" /> {t.cartao.conferido(formatDate(responder.approved_at))}
          </p>
        )}
        {responder?.background_checked_at && (
          <p className="flex items-center gap-1 text-sm text-gray-700">
            <BadgeCheck size={16} className="shrink-0 text-green-600" aria-hidden="true" />{' '}
            {t.cartao.antecedentes(formatDate(responder.background_checked_at))}
          </p>
        )}
        {responder?.registry_confirmed && (
          <p className="flex items-center gap-1 text-sm text-gray-700">
            <BadgeCheck size={16} className="shrink-0 text-green-600" aria-hidden="true" /> {t.cartao.registro}
          </p>
        )}
        {responder && (
          <p className="flex items-center gap-1 text-sm text-gray-700">
            <Star size={16} className="shrink-0 text-amber-500" aria-hidden="true" />{' '}
            {responder.rating_count > 0 && responder.rating_avg !== null
              ? t.cartao.nota(String(responder.rating_avg).replace('.', ','), responder.rating_count)
              : t.cartao.semNota}
          </p>
        )}
        {slug && (
          <Link to={`/p/${slug}`} className="inline-block text-sm text-primary underline">
            {t.cartao.pagina}
          </Link>
        )}
      </div>
    </div>
  );
};

const RequestLiveStatus: React.FC<Props> = ({ request, live, occupationName, neighborhoodName, userId, loadedAt, callMissed = false, onChanged }) => {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [waitlisted, setWaitlisted] = useState(false);

  const open = request.status === 'open';
  const call = live?.call ?? null;
  const calling = open && !!call?.live;
  const notified = live?.notified ?? 0;
  const proposals = live?.proposals ?? 0;
  const noOffer = open && live !== null && live.eligible === 'none' && notified === 0;
  const renotifyAfter = live ? Date.parse(live.renotify_after) : Number.NaN;
  const quiet = open && live !== null && proposals === 0 && !noOffer && Number.isFinite(renotifyAfter) && loadedAt >= renotifyAfter;

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await action());
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={t.linhaTitulo} className="space-y-4">
      <CallNowStatus call={call} open={open} missed={callMissed} loadedAt={loadedAt} />
      {!calling && !call?.booking && <div className="rounded-2xl border border-gray-100 bg-white p-5">
        <h2 className="text-lg font-bold text-gray-800">
          {t.linhaTitulo}
        </h2>
        <ol className="mt-3 space-y-3">
          <Step done>{t.enviado}</Step>
          <Step done={notified > 0}>{notified > 0 ? t.avisados(notified) : t.avisando}</Step>
          <Step done={proposals > 0}>{proposals > 0 ? t.primeira : t.esperando}</Step>
        </ol>
        {open && (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-gray-600">{t.abertoAte(formatDate(request.expires_at))}</p>
            <LiveStatus
              updatedAt={loadedAt}
              next={proposals > 0 ? undefined : t.aparece}
              // The two blocks below already offer a person when there is nobody around or a whole day went by
              help={
                proposals === 0 && !noOffer && !quiet && loadedAt - Date.parse(request.created_at) >= HELP_AFTER_MS ? (
                  <HumanHelp occupationName={occupationName} neighborhoodName={neighborhoodName} />
                ) : undefined
              }
            />
          </div>
        )}
      </div>}

      {notice && (
        <p role="status" className="rounded-2xl border border-green-100 bg-green-50 p-4 text-base text-green-800">
          {notice}
        </p>
      )}
      <ErrorAlert error={error} />

      {open && userId && !noOffer && proposals === 0 && (
        <Suspense fallback={null}>
          <PushOptIn userId={userId} moment="pedido" />
        </Suspense>
      )}

      {noOffer && (
        <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-5">
          <h2 className="text-lg font-bold text-gray-800">{t.semOfertaTitulo(occupationName, neighborhoodName)}</h2>
          <p className="text-base text-gray-700">{t.semOfertaTexto}</p>
          {waitlisted ? (
            <p role="status" className="text-base text-green-800">
              {t.avisarMeFeito}
            </p>
          ) : (
            userId && (
              <Button
                variant="simple"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await joinWaitlist({ userId, neighborhoodId: request.neighborhood_id, occupationSlug: request.occupation_slug });
                    setWaitlisted(true);
                    return null;
                  })
                }
              >
                <BellPlus size={18} aria-hidden="true" /> {t.avisarMe}
              </Button>
            )
          )}
          <HumanHelp occupationName={occupationName} neighborhoodName={neighborhoodName} />
        </div>
      )}

      {quiet && !editing && (
        <div className="space-y-3 rounded-2xl border border-amber-100 bg-amber-50 p-5">
          <h2 className="text-lg font-bold text-gray-800">{t.semRespostaTitulo}</h2>
          <p className="text-base text-gray-700">{t.semRespostaTexto}</p>
          <Button variant="simple" disabled={busy} onClick={() => run(async () => t.reavisados(await renotifyRequest(request.id)))}>
            {busy ? t.reavisando : t.reavisar}
          </Button>
          <Button variant="simpleSecondary" disabled={busy} onClick={() => setEditing(true)}>
            {t.editar}
          </Button>
          <HumanHelp occupationName={occupationName} neighborhoodName={neighborhoodName} />
        </div>
      )}

      {open && (
        <details className="rounded-2xl border border-gray-100 bg-white p-5" open={editing || undefined}>
          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 text-base font-semibold text-gray-800">{t.mais} <ChevronDown size={20} aria-hidden="true" /></summary>
          {editing ? (
            <EditForm
              request={request}
              locked={proposals > 0}
              onDone={saved => {
                setEditing(false);
                if (saved) {
                  setNotice(t.salvo);
                  onChanged();
                }
              }}
            />
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Button variant="simpleSecondary" onClick={() => setEditing(true)}>
                {t.editar}
              </Button>
              <Button variant="simpleSecondary" className="text-red-700" onClick={() => setConfirming(true)}>
                {t.cancelar}
              </Button>
            </div>
          )}
        </details>
      )}

      <ConfirmDialog
        open={confirming}
        title={t.cancelarTitulo}
        confirmLabel={t.cancelarSim}
        cancelLabel={t.cancelarNao}
        danger
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={() =>
          run(async () => {
            await cancelRequest(request.id);
            setConfirming(false);
            return t.cancelado;
          })
        }
      >
        {t.cancelarTexto}
      </ConfirmDialog>
    </section>
  );
};

export default RequestLiveStatus;
