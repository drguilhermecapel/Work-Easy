import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import ActionBar from './ActionBar';
import { simpleButton } from './classes';
import { readDraft, writeDraft } from '../../lib/useDraft';
import { trackStep, type StepPhase, type TrackOptions, type TrackedJourney } from '../../lib/journey';
import { kit } from '../../copy/comum/kit';

export interface FlowStep {
  id: string;
  /** The one question of this screen. */
  title: string;
  content: ReactNode;
  /** False keeps "Continuar" off until the answer is given. */
  canContinue?: boolean;
  /** The content has its own buttons for now: no main action below. */
  ownActions?: boolean;
}

/**
 * One question per screen (plan FD-06): title, one field or choice, "Voltar", "Passo 2 de 4" and the main action at
 * the bottom. The question takes the focus when the screen changes, so a screen reader reads it first. With
 * `draftKey`, the step the person is on survives a reload for 24 hours (the answers are the parent's, see
 * lib/useDraft.ts). With `track`, the journey's start and end are measured by itself (lib/journey.ts); `onStep` tells each question seen and answered.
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
  const [index, setIndex] = useState(() => {
    const saved = draftKey ? readDraft<number>(`${draftKey}:passo`) : null;
    return saved !== null && saved >= 0 && saved < steps.length ? saved : 0;
  });
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const tracked = useRef(false);

  const step = steps[Math.min(index, steps.length - 1)];

  useEffect(() => {
    if (!track || tracked.current) return;
    tracked.current = true;
    trackStep(track.journey, 'jornada', 'start', { hasAccount: track.hasAccount, uiVersion: track.uiVersion ?? 'nova' });
  }, [track]);

  const onStep = track?.onStep;
  useEffect(() => onStep?.(step.id, 'start'), [onStep, step.id]);

  useEffect(() => {
    if (draftKey) writeDraft(`${draftKey}:passo`, index);
    // The first screen keeps the page's own focus; later ones put the question first
    if (moved.current) titleRef.current?.focus();
  }, [draftKey, index, step.title]);

  const last = index === steps.length - 1;
  const canContinue = step.canContinue !== false && !step.ownActions && !busy;

  const go = (next: number) => {
    moved.current = true;
    setIndex(next);
  };

  const advance = async () => {
    if (!canContinue) return;
    onStep?.(step.id, 'done');
    if (!last) {
      go(index + 1);
      return;
    }
    setBusy(true);
    try {
      const ended = await onFinish();
      if (track && ended !== false) trackStep(track.journey, 'jornada', 'done', { hasAccount: track.hasAccount, uiVersion: track.uiVersion ?? 'nova' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={event => {
        event.preventDefault();
        void advance();
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-2">
        {index > 0 || onExit ? (
          <button
            type="button"
            onClick={() => (index > 0 ? go(index - 1) : onExit?.())}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl px-2 text-base font-medium text-gray-700 hover:bg-gray-50"
          >
            <ArrowLeft size={20} aria-hidden="true" />
            {kit.back}
          </button>
        ) : (
          <span />
        )}
        {steps.length > 1 && <p className="text-base text-gray-600">{kit.progress(index + 1, steps.length)}</p>}
      </div>
      <h2 ref={titleRef} tabIndex={-1} className="text-2xl font-bold text-gray-800 focus:outline-hidden">
        {step.title}
      </h2>
      <div key={step.id}>{step.content}</div>
      {!step.ownActions && (
        <ActionBar>
          <button type="submit" className={simpleButton} disabled={!canContinue}>
            {busy ? kit.busy : last ? finishLabel : kit.next}
          </button>
        </ActionBar>
      )}
    </form>
  );
};

export default StepFlow;
