import React, { Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, MessageCircle } from 'lucide-react';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import FoldRow from '../ui/FoldRow';
import LiveStatus from '../ui/LiveStatus';
import CallNowStatus from './CallNowStatus';
import { cardClassRoomy, panelFlat, simpleButton, simpleSecondaryButton } from '../ui/classes';
import { features } from '../../config/features';
import { combinado } from '../../copy/cliente/combinado';
import { pedidoVivo as t } from '../../copy/cliente/pedidoVivo';
import { focusOnMount } from '../../lib/focusOnMount';
import { lazyPiece } from '../../lib/lazyPiece';
import { externalLinkProps } from '../../platform/external';
import { conciergeLink } from '../../pages/cliente/concierge';
import { shortDate } from '../../pages/cliente/labels';
import type { Moment } from '../../pages/cliente/pedidoVivoModel';
import { cancelRequest, renotifyRequest, type RequestLiveStatus as LiveAnswer } from '../../services/requests';
import type { RequestRow } from '../../services/types';

// Plan SC-06: what is going on with the request, in one card with one title and at most one blue button, and the actions
// on it. The page rereads itself (pages/cliente/PedidoAoVivo.tsx); this block only draws what was read.

const PushOptIn = lazyPiece(() => import('../avisos/PushOptIn'));

interface Props {
  request: RequestRow;
  live: LiveAnswer | null;
  moment: Moment;
  /** Someone answered, even if that answer can no longer be chosen. */
  answered: boolean;
  /** First name of who was chosen and the booking it became; empty and null while unknown. */
  chosenName: string;
  bookingId: string | null;
  occupationName: string;
  neighborhoodName: string;
  userId: string | null;
  /** When the data was read: the reference for "a day without an answer". */
  loadedAt: number;
  /** The day she asked for is gone, and the request is still open. */
  dayPassed: boolean;
  /** Plan SC-12: the request was made to call now and the call did not go out. */
  callMissed: boolean;
  onEdit: () => void;
  /** How the edit form this block comes back from ended. */
  edited: 'saved' | 'left' | null;
  /** With the request as this block left it, when it knows it. */
  onChanged: (request?: RequestRow) => void;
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

/** WhatsApp with the request already told; without a number, the help page. */
const HumanHelp: React.FC<{ occupationName: string; neighborhoodName: string; main?: boolean }> = ({ occupationName, neighborhoodName, main = false }) => {
  const number = features.conciergeWhatsApp;
  const look = main ? simpleButton : simpleSecondaryButton;
  const label = (
    <>
      <MessageCircle size={18} aria-hidden="true" /> {t.pessoa}
    </>
  );
  return number ? (
    <a {...externalLinkProps(conciergeLink(number, t.pessoaMensagem(occupationName, neighborhoodName)))} className={look}>
      {label}
    </a>
  ) : (
    <Link to="/sac" className={look}>
      {label}
    </Link>
  );
};

const RequestLiveStatus: React.FC<Props> = ({
  request,
  live,
  moment,
  answered,
  chosenName,
  bookingId,
  occupationName,
  neighborhoodName,
  userId,
  loadedAt,
  dayPassed,
  callMissed,
  onEdit,
  edited,
  onChanged,
}) => {
  const [confirming, setConfirming] = useState(false);
  const [canceled, setCanceled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(edited === 'saved' ? t.salvo : null);
  const [error, setError] = useState<unknown>(null);

  const waiting = moment === 'waiting' || moment === 'quiet' || moment === 'answered';
  const open = waiting || moment === 'nobody';
  // With an answer to choose, the day is settled with who answered
  const late = dayPassed && open && moment !== 'answered';
  const call = live?.call ?? null;
  const notified = live?.notified ?? 0;
  const until = shortDate(request.expires_at);
  const names = { occupationName, neighborhoodName };
  const title: Record<Moment, string> = {
    nobody: t.semOfertaTitulo(neighborhoodName),
    waiting: t.linhaTitulo,
    quiet: t.semRespostaTitulo,
    answered: t.linhaTitulo,
    matched: t.escolhido(chosenName),
    closed: answered ? t.ninguemEscolhido : t.ninguemRespondeu,
    canceled: t.voceCancelou,
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={t.linhaTitulo} className="space-y-4">
      {notice && (
        <p
          ref={focusOnMount}
          tabIndex={-1}
          role="status"
          className="scroll-mt-32 rounded-2xl border border-green-100 bg-green-50 p-4 text-base text-green-800 focus:outline-hidden"
        >
          {notice}
        </p>
      )}
      {!confirming && <ErrorAlert error={error} />}

      <CallNowStatus call={call} open={open} missed={callMissed} loadedAt={loadedAt} />

      {!(open && call?.live) && !call?.booking && (
        <div className={`${cardClassRoomy} space-y-3`}>
          {/* Always the same element, so that a new title is announced when the screen changes by itself */}
          <div role="status">
            <h2
              // The button that canceled is gone: the focus goes to the answer
              ref={canceled ? focusOnMount : undefined}
              tabIndex={-1}
              className="text-lg font-bold text-gray-800 focus:outline-hidden"
            >
              {title[moment]}
            </h2>
          </div>

          {moment === 'nobody' && (
            <>
              <p className="text-base text-gray-700">{t.semOfertaTexto(until)}</p>
              {!late && <HumanHelp {...names} main />}
            </>
          )}

          {waiting && (
            <ol className="space-y-3">
              <Step done>{t.enviado}</Step>
              {live && <Step done>{notified > 0 ? t.avisados(notified) : t.jaAparece}</Step>}
              {moment !== 'quiet' && (
                <Step done={moment === 'answered'}>
                  <span role="status">{moment === 'answered' ? t.primeira : t.esperando}</span>
                </Step>
              )}
            </ol>
          )}
          {late && (
            <>
              <p className="text-base font-medium text-gray-800">{t.diaJaFoi}</p>
              {/* Back from the form without saving: the focus returns to the button that opened it */}
              <Button variant="simple" autoFocus={edited === 'left'} onClick={onEdit}>
                {t.outroDia}
              </Button>
              <HumanHelp {...names} />
            </>
          )}
          {/* Nobody is told again about a day that is gone */}
          {moment === 'quiet' && !late && (
            <>
              <Button
                variant="simple"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    setNotice(t.reavisados(await renotifyRequest(request.id)));
                    onChanged();
                  })
                }
              >
                {busy ? t.reavisando : t.reavisar}
              </Button>
              <HumanHelp {...names} />
            </>
          )}
          {waiting && (
            <>
              <p className="text-base text-gray-600">{t.abertoAte(until)}</p>
              <LiveStatus
                updatedAt={loadedAt}
                next={moment === 'answered' ? undefined : t.aparece}
                help={moment === 'waiting' && !late && loadedAt - Date.parse(request.created_at) >= HELP_AFTER_MS ? <HumanHelp {...names} /> : undefined}
              />
            </>
          )}

          {moment === 'matched' && (
            <Link to={bookingId ? `/atendimentos/${bookingId}` : '/meus-servicos'} className={simpleButton}>
              {combinado.verAtendimento}
            </Link>
          )}
          {moment === 'closed' && (
            <Link to={`/pedido?servico=${request.occupation_slug}`} className={simpleButton}>
              {t.pedirDeNovo}
            </Link>
          )}
          {moment === 'canceled' && (
            <Link to="/pedido" className={simpleButton}>
              {t.outroPedido}
            </Link>
          )}
        </div>
      )}

      {moment === 'waiting' && userId && (
        <Suspense fallback={null}>
          <PushOptIn userId={userId} moment="pedido" />
        </Suspense>
      )}

      {open && (
        <div className={panelFlat}>
          <FoldRow title={t.mais} open={edited === 'left' && !late}>
            <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2">
              {/* Back from the form without saving: the focus returns to the button that opened it */}
              <Button variant="simpleSecondary" autoFocus={edited === 'left' && !late} onClick={onEdit}>
                {t.editar}
              </Button>
              <Button
                variant="simpleSecondary"
                className="text-red-700"
                onClick={() => {
                  setError(null);
                  setConfirming(true);
                }}
              >
                {t.cancelar}
              </Button>
            </div>
          </FoldRow>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title={t.cancelarTitulo}
        confirmLabel={t.cancelarSim}
        cancelLabel={t.cancelarNao}
        danger
        busy={busy}
        onCancel={() => {
          setError(null);
          setConfirming(false);
        }}
        onConfirm={() =>
          run(async () => {
            await cancelRequest(request.id);
            setCanceled(true);
            setConfirming(false);
            onChanged({ ...request, status: 'canceled' });
          })
        }
      >
        <p>{t.cancelarTexto}</p>
        <ErrorAlert error={error} className="mt-3" />
      </ConfirmDialog>
    </section>
  );
};

export default RequestLiveStatus;
