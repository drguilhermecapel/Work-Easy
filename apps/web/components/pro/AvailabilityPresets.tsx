import React, { useRef, useState } from 'react';
import { simples } from '../../copy/trabalho/simples';
import { setWeeklyHours, type AvailabilityRow } from '../../services/proAgenda';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import { cardClassRoomy } from '../ui/classes';
import { simpleScope } from '../ui/simpleScope';
import ConfirmDialog from '../ui/ConfirmDialog';
import { weekSummary } from './weekSummary';

const t = simples.horarios;
const PRESETS = [
  { label: t.uteis, weekdays: [1, 2, 3, 4, 5] },
  { label: t.todos, weekdays: [1, 2, 3, 4, 5, 6, 0] },
] as const;
type Preset = (typeof PRESETS)[number];

/** Plan QT-10: the working hours in one line and one tap. `children` is the day-by-day editor, behind "Escolher". */
const AvailabilityPresets: React.FC<{ providerId: string; availability: AvailabilityRow[]; onChanged: () => void; children: React.ReactNode }> = ({
  providerId,
  availability,
  onChanged,
  children,
}) => {
  const empty = availability.length === 0;
  const [changing, setChanging] = useState(false);
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState<Preset | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const saving = useRef(false);

  const save = async (preset: Preset) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      await setWeeklyHours({ providerId, weekdays: preset.weekdays, start: '08:00', end: '18:00' });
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
      <h2 id="agenda-horarios" className="text-lg font-bold text-gray-800">{t.titulo}</h2>
      {empty ? (
        <p className="text-base text-gray-700">{t.nenhum}</p>
      ) : (
        <ul className="text-base font-semibold text-gray-800">
          {weekSummary(availability).map(line => <li key={line}>{line}</li>)}
        </ul>
      )}
      <p role="status" className={saved ? 'text-base text-green-700' : 'sr-only'}>{saved ? t.salvo : ''}</p>
      {empty || changing ? (
        <>
          {PRESETS.map((preset, index) => (
            <Button
              key={preset.label}
              variant={index === 0 && empty ? 'simple' : 'simpleSecondary'}
              disabled={busy}
              onClick={() => (empty ? void save(preset) : setAsking(preset))}
            >
              {preset.label}
            </Button>
          ))}
          <Button variant="simpleSecondary" aria-expanded={picking} onClick={() => { setChanging(true); setPicking(!picking); }}>{t.escolher}</Button>
          {picking && <div className={simpleScope}>{children}</div>}
        </>
      ) : (
        <Button variant="simpleSecondary" onClick={() => setChanging(true)}>{t.mudar}</Button>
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
