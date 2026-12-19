import { todayInSaoPaulo } from '../../lib/timezone';
import Field from '../ui/Field';
import { inputClass } from '../ui/classes';

interface Props {
  from: string;
  to: string;
  setFrom: (value: string) => void;
  setTo: (value: string) => void;
}

export default function Horarios({ from, to, setFrom, setTo }: Props) {
  const today = todayInSaoPaulo();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field id="turno-inicio" label="Início" className="min-w-0">
        <input type="datetime-local" required id="turno-inicio" min={`${today}T00:00`} className={`${inputClass} min-w-0`}
          value={from} onChange={event => setFrom(event.target.value)} />
      </Field>
      <Field id="turno-fim" label="Término" className="min-w-0">
        <input type="datetime-local" required id="turno-fim" min={from || `${today}T00:00`} className={`${inputClass} min-w-0`}
          value={to} onChange={event => setTo(event.target.value)} />
      </Field>
    </div>
  );
}
