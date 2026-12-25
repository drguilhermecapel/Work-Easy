import React, { ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import ActionBar from './ActionBar';
import { simpleButton } from './classes';
import { readDraft, writeDraft } from '../../lib/useDraft';
import { useStillAt } from '../../lib/whenHere';
import { trackStep, type StepPhase, type TrackOptions, type TrackedJourney } from '../../lib/journey';
import { kit } from '../../copy/comum/kit';

/** What the content of a question can do with the flow. */
interface FlowControls {
  /**
   * A tap on a good answer goes on by itself. Never call it for typing or for the arrow keys, which would take the
   * screen away from who is still choosing.
   */
  next: () => void;
  /** Opens one question to change its answer. Answering it, or "Voltar", returns to the screen that asked. */
  goTo: (id: string) => void;
  /**
   * Id of the line that says what is missing, while it shows. What has to be answered points to it with
   * `aria-describedby` (the field, or the group of options) and takes the focus.
   */
  missingId?: string;
}

export interface FlowStep {
  id: string;
  /** The one question of this screen. */
  title: string;
  content: ReactNode | ((flow: FlowControls) => ReactNode);
  /** False while the answer is not given. */
  canContinue?: boolean;
  /** What is missing, said when "Continuar" is tapped too early. Without it the button is off, and explains nothing. */
  missing?: string;
  /** The answer is there but cannot be checked yet (its list is still loading): a later screen may open anyway. */
  answered?: boolean;
  /** The content has its own buttons for now: no main action below. */
  ownActions?: boolean;
}

/** Kept in the history entry of each screen, so the phone's own Back returns one question instead of leaving. */
export interface FlowState {
  passo?: string;
  /** The entry before this one is the screen that led here. */
  daqui?: boolean;
  /** That screen asked only to change this answer. */
  mudar?: boolean;
}

/**
 * One question per screen (plan FD-06): title, one field or choice, "Voltar", "Passo 2 de 4" and the main action at
 * the bottom. The question takes the focus when the screen changes, so a screen reader reads it first. With
 * `draftKey`, the step the person is on survives a reload for 24 hours (the answers are the parent's, see
 * lib/useDraft.ts), and it never opens past a question without an answer. With `track`, the journey's start and end
 * are measured by itself (lib/journey.ts); `onStep` tells each question seen and answered. Needs the router around it.
 */
const StepFlow: React.FC<{
  steps: readonly FlowStep[];
  /** False says the flow did not end here (refused, or signing in first), so its end is not measured. */
  onFinish: () => void | boolean | Promise<void | boolean>;
  finishLabel?: string;
  draftKey?: string;
  track?: { journey: TrackedJourney; onStep?: (id: string, phase: StepPhase) => void } & TrackOptions;
  /** "Voltar" on the first screen: leave the flow. */
  onExit?: () => void;
}> = ({ steps, onFinish, finishLabel = kit.finish, draftKey, track, onExit }) => {
  const id = useId();
  const navigate = useNavigate();
  const location = useLocation();
  const { passo, daqui, mudar } = (location.state ?? {}) as FlowState;
  const [resumed] = useState(() => (draftKey ? readDraft<unknown>(`${draftKey}:passo`) : null));
  const [busy, setBusy] = useState(false);
  /** The screen where "Continuar" came too early, until the person starts to answer it. */
  const [early, setEarly] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const shown = useRef<string | null>(null);
  /** The screen where a series of quick taps began. */
  const tapped = useRef('');
  const tracked = useRef(false);

  const asked = Math.max(0, steps.findIndex(item => item.id === (passo ?? resumed)));
  const open = steps.findIndex(item => item.canContinue === false && !item.answered);
  const index = open === -1 ? asked : Math.min(asked, open);
  const step = steps[index];
  const led = daqui === true && passo === step.id;
  const changing = led && mudar === true;

  useEffect(() => {
    if (!track || tracked.current) return;
    tracked.current = true;
    trackStep(track.journey, 'jornada', 'start', { hasAccount: track.hasAccount, uiVersion: track.uiVersion ?? 'nova' });
  }, [track]);

  const onStep = track?.onStep;
  useEffect(() => onStep?.(step.id, 'start'), [onStep, step.id]);

  useEffect(() => {
    if (draftKey) writeDraft(`${draftKey}:passo`, step.id);
  }, [draftKey, step.id]);

  // The first screen keeps the page's own focus; later ones put the question first. The last screen may also turn into
  // another one (choosing an hour, then confirming it): its title changes and the id does not
  const screen = `${step.id}:${step.title}`;
  useEffect(() => {
    if (shown.current !== null && shown.current !== screen) titleRef.current?.focus();
    shown.current = screen;
  }, [screen]);

  const put = (state: FlowState, replace: boolean) =>
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace, state: { ...(location.state as object | null), ...state } },
    );

  // Held back at a question without an answer, this entry becomes that question. Otherwise the page would turn by
  // itself while the person types ("Vila Maria", on the way to "Vila Mariana")
  const held = asked !== index;
  const settle = useEffectEvent(() => put({ passo: step.id, daqui: false, mudar: false }, true));
  // What held it back may arrive after the person went to another screen: then only if they come back to this one
  const here = useStillAt(location.key);
  useEffect(() => {
    if (held && here) settle();
  }, [held, here, passo]);

  const last = index === steps.length - 1;
  const canContinue = step.canContinue !== false && !step.ownActions && !busy;
  const missing = early === step.id && step.canContinue === false ? step.missing : undefined;
  const lineId = `${id}-falta`;
  const missingId = missing ? lineId : undefined;

  const show = (next: string, change = false) => {
    // The entry left behind says its own question, or a reload and then Back would not know where to return
    if (passo !== step.id) put({ passo: step.id }, true);
    put({ passo: next, daqui: true, mudar: change }, false);
  };

  const back = () => {
    if (led) navigate(-1);
    else if (index === 0) onExit?.();
    else put({ passo: steps[index - 1].id, daqui: false, mudar: false }, true);
  };

  /** The answer of this question is given: the next one, or back to the screen that asked to change it. */
  const goOn = () => {
    onStep?.(step.id, 'done');
    setEarly(null);
    if (changing) navigate(-1);
    else show(steps[index + 1].id);
  };

  const advance = async () => {
    if (!canContinue) {
      if (step.canContinue === false && step.missing && !busy) {
        flushSync(() => setEarly(step.id));
        // To what the line speaks of: the text field would open the phone's keyboard over options that only need a tap
        const place = contentRef.current?.querySelector(`[aria-describedby="${lineId}"]`) ?? contentRef.current;
        const field = 'input, select, textarea, button';
        (place?.matches(field) ? (place as HTMLElement) : place?.querySelector<HTMLElement>(field))?.focus();
        // "Continuar" is always at hand, the line may be far above it
        lineRef.current?.scrollIntoView?.({ block: 'nearest' });
      }
      return;
    }
    if (!last) {
      goOn();
      return;
    }
    onStep?.(step.id, 'done');
    setBusy(true);
    try {
      const ended = await onFinish();
      if (track && ended !== false) trackStep(track.journey, 'jornada', 'done', { hasAccount: track.hasAccount, uiVersion: track.uiVersion ?? 'nova' });
    } finally {
      setBusy(false);
    }
  };

  // The answer of this tap is in `steps` when the next screen is drawn. The last screen only ends by its own button
  const next = () => {
    if (!last && !busy) goOn();
  };

  return (
    <form
      noValidate
      onSubmit={event => {
        event.preventDefault();
        void advance();
      }}
      onClickCapture={event => {
        // The second tap of a double tap falls on the next question, or on "Enviar": it answers nothing there
        if (event.detail < 2) tapped.current = screen;
        else if (tapped.current !== screen) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-2">
        {index > 0 || onExit || led ? (
          <button
            type="button"
            onClick={back}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl px-2 text-base font-medium text-gray-700 hover:bg-gray-50"
          >
            <ArrowLeft size={20} aria-hidden="true" />
            {kit.back}
          </button>
        ) : (
          <span />
        )}
        {/* "Passo 1 de 4" would say that changing one answer starts everything again */}
        {steps.length > 1 && !changing && <p className="text-base text-gray-600">{kit.progress(index + 1, steps.length)}</p>}
      </div>
      <h2 ref={titleRef} tabIndex={-1} className="text-2xl font-bold text-gray-800 focus:outline-hidden">
        {step.title}
      </h2>
      {missing && (
        <p ref={lineRef} id={missingId} role="alert" className="text-base font-semibold text-red-700">
          {missing}
        </p>
      )}
      <div key={step.id} ref={contentRef} onInput={() => setEarly(null)} onClickCapture={() => setEarly(null)}>
        {typeof step.content === 'function' ? step.content({ next, goTo: target => show(target, true), missingId }) : step.content}
      </div>
      {!step.ownActions && (
        <ActionBar>
          <button
            type="submit"
            className={simpleButton}
            disabled={busy || (!canContinue && !step.missing)}
            aria-describedby={missingId}
          >
            {busy ? kit.busy : last ? finishLabel : kit.next}
          </button>
        </ActionBar>
      )}
    </form>
  );
};

export default StepFlow;
