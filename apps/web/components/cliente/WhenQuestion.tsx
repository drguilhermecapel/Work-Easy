import React, { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { chamarAgora } from '../../copy/cliente/chamarAgora';
import { pedido as t } from '../../copy/cliente/pedido';
import { dayOptions, whenReady, type GuidedDraft } from '../../pages/cliente/pedidoGuiadoModel';
import { WANTED_PERIODS } from '../../services/requests';
import OptionButton from '../ui/OptionButton';
import { simpleInput, simpleLabel } from '../ui/classes';

type When = Pick<GuidedDraft, 'when' | 'day' | 'period'>;

/** The bar with "Continuar" and the menu of the site cover the end of the page: what is scrolled to stops above them. */
const ABOVE_THE_BAR = { scrollMarginBottom: '10rem' };

/**
 * "Quando você precisa?" (plan SC-05) by touch only: the days of one week by name, the calendar for the rest, and the
 * time of the day right below. A tap that completes the answer goes on by itself (`onDone`).
 */
const WhenQuestion: React.FC<{
  answer: When;
  today: string;
  /** Someone can be called right now (plan SC-12). */
  callable: boolean;
  missingId?: string;
  onAnswer: (answer: Partial<When>) => void;
  onDone: () => void;
}> = ({ answer, today, callable, missingId, onAnswer, onDone }) => {
  const days = dayOptions(today);
  const [calendar, setCalendar] = useState(answer.when === 'day' && !days.some(option => option.day === answer.day));
  const dateRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const timeLabelRef = useRef<HTMLParagraphElement>(null);

  const finish = (when: 'now' | 'asap') => {
    onAnswer({ when, day: '' });
    onDone();
  };

  const showTime = () => timeRef.current?.scrollIntoView?.({ block: 'nearest' });

  const pickDay = (day: string) => {
    flushSync(() => {
      setCalendar(false);
      onAnswer({ when: 'day', day });
    });
    // What is asked now appeared below the finger: a screen reader is taken to it too
    timeLabelRef.current?.focus({ preventScroll: true });
    showTime();
  };

  const openCalendar = () => {
    flushSync(() => {
      setCalendar(true);
      if (!calendar) onAnswer({ when: 'day', day: '' });
    });
    dateRef.current?.focus();
    try {
      dateRef.current?.showPicker?.();
    } catch {
      // Not every browser opens it by script: the field is on the screen
    }
  };

  return (
    <div className="space-y-5">
      <div role="group" aria-label={t.quando} aria-describedby={calendar ? undefined : missingId} className="grid grid-cols-2 gap-2">
        {callable && (
          <div className="col-span-2">
            <OptionButton selected={answer.when === 'now'} onClick={() => finish('now')}>{chamarAgora.opcao}</OptionButton>
          </div>
        )}
        <div className="col-span-2">
          <OptionButton selected={answer.when === 'asap'} onClick={() => finish('asap')}>{t.quantoAntes}</OptionButton>
        </div>
        {days.map(({ day, label }) => (
          <OptionButton key={day} selected={answer.when === 'day' && !calendar && answer.day === day} onClick={() => pickDay(day)}>
            {label}
          </OptionButton>
        ))}
        <OptionButton selected={answer.when === 'day' && calendar} onClick={openCalendar}>{t.outroDia}</OptionButton>
      </div>
      {answer.when === 'day' && calendar && (
        <div>
          <label htmlFor="pedido-dia" className={simpleLabel}>
            {t.diaEscolhido}
          </label>
          <input
            ref={dateRef}
            id="pedido-dia"
            type="date"
            min={today}
            className={simpleInput}
            style={ABOVE_THE_BAR}
            aria-invalid={missingId ? true : undefined}
            aria-describedby={missingId}
            value={answer.day}
            onChange={event => {
              flushSync(() => onAnswer({ day: event.target.value }));
              showTime();
            }}
          />
        </div>
      )}
      {answer.when === 'day' && whenReady(answer, today) && (
        <div ref={timeRef} role="group" aria-labelledby="pedido-periodo" style={ABOVE_THE_BAR}>
          <p ref={timeLabelRef} id="pedido-periodo" tabIndex={-1} className={`${simpleLabel} focus:outline-hidden`}>
            {t.periodoLegenda}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {WANTED_PERIODS.map(period => (
              <OptionButton
                key={period}
                selected={answer.period === period}
                onClick={() => {
                  onAnswer({ period });
                  onDone();
                }}
              >
                {t.periodos[period]}
              </OptionButton>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default WhenQuestion;
