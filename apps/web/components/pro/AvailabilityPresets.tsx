import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { simples } from '../../copy/trabalho/simples';
import { setWeeklyHours, type AvailabilityRow } from '../../services/proAgenda';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import { cardClassRoomy, simpleButton } from '../ui/classes';
import ConfirmDialog from '../ui/ConfirmDialog';
import FocusedStatus from '../ui/FocusedStatus';
import { weekSummary } from './weekSummary';

const t = simples.horarios;
const PRESETS = [
  { label: t.uteis, weekdays: [1, 2, 3, 4, 5] },
  { label: t.todos, weekdays: [1, 2, 3, 4, 5, 6, 0] },
] as const;
type Preset = (typeof PRESETS)[number];

interface Props {
  availability: AvailabilityRow[];
  /** Nothing else on the screen asks for the first tap: the first preset is the main button. */
  main: boolean;
  onChanged: () => void;
  /** The day-by-day editor, behind "Escolher". */
  children: React.ReactNode;
}

/** Plan QT-10: the working hours in one line and one tap. */
const AvailabilityPresets: React.FC<Props> = ({ availability, main, onChanged, children }) => {
  const empty = availability.length === 0;
  // Who came to say the hours for the first time goes on to the next step of the home; who only changes them stays
  const [first] = useState(empty);
  const [changing, setChanging] = useState(false);
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState<Preset | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const saving = useRef(false);
  // The hours just saved are read again a moment later: the questions leave the screen at once
  const asks = changing || (empty && !saved);

  // "Escolher os horários" of the home comes with #horarios: straight here, after the page itself took the focus
  // (components/AccessibilityLayer.tsx)
  const title = useRef<HTMLHeadingElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== '#horarios') return;
    const timer = setTimeout(() => {
      title.current?.scrollIntoView?.({ block: 'start' });
      title.current?.focus({ preventScroll: true });
    }, 150);
    return () => clearTimeout(timer);
  }, [hash]);

  const save = async (preset: Preset) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      await setWeeklyHours({ weekdays: preset.weekdays, start: '08:00', end: '18:00' });
      setSaved(true);
      setChanging(false);
      setPicking(false);
    } catch (err) {
      setError(err);
    } finally {
      saving.current = false;
      setBusy(false);
      setAsking(null);
      onChanged();
    }
  };

  return (
    <section aria-labelledby="agenda-horarios" className={`${cardClassRoomy} space-y-3`}>
      <h2 id="agenda-horarios" ref={title} tabIndex={-1} className="scroll-mt-20 text-lg font-bold text-gray-800 focus:outline-hidden">{t.titulo}</h2>
      {empty && asks && <p className="text-base text-gray-700">{t.nenhum}</p>}
      {!empty && (
        <ul className="text-base font-semibold text-gray-800">
          {weekSummary(availability).map(line => <li key={line}>{line}</li>)}
        </ul>
      )}
      {saved && (
        <FocusedStatus>
          <p>{t.salvo}</p>
          {first && <Link to="/pro" className={simpleButton}>{t.proximoPasso}</Link>}
        </FocusedStatus>
      )}
      {asks ? (
        <>
          {PRESETS.map((preset, index) => (
            <Button
              key={preset.label}
              variant={index === 0 && empty && main ? 'simple' : 'simpleSecondary'}
              disabled={busy}
              onClick={() => (empty ? void save(preset) : setAsking(preset))}
            >
              {preset.label}
            </Button>
          ))}
          <Button variant="simpleSecondary" aria-expanded={picking} onClick={() => { setChanging(true); setPicking(!picking); }}>{t.escolher}</Button>
          {picking && children}
          {/* Hours picked by hand are saved one by one: this says that they are all there */}
          {changing && !empty && (
            <Button variant="simpleSecondary" onClick={() => { setChanging(false); setPicking(false); setSaved(true); }}>{t.pronto}</Button>
          )}
        </>
      ) : (
        <Button variant="simpleSecondary" onClick={() => { setChanging(true); setSaved(false); }}>{t.mudar}</Button>
      )}
      <ErrorAlert error={error} />
      <ConfirmDialog
        open={asking !== null}
        title={t.trocarTitulo}
        confirmLabel={busy ? t.salvando : t.trocarSim}
        cancelLabel={t.voltar}
        busy={busy}
        onConfirm={() => asking && void save(asking)}
        onCancel={() => setAsking(null)}
      >
        {asking && t.trocarTexto(asking.label.charAt(0).toLowerCase() + asking.label.slice(1))}
      </ConfirmDialog>
    </section>
  );
};

export default AvailabilityPresets;
