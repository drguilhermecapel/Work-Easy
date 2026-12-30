import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import { linkClass, simpleInput } from '../../components/ui/classes';
import Select from '../../components/ui/Select';
import Chips from '../../components/ui/Chips';
import StepFlow, { type FlowStep } from '../../components/ui/StepFlow';
import { cadastro as t } from '../../copy/corrida/cadastro';
import { coresDoCarro } from '../../copy/corrida/cores';
import { clearDraft, useDraft } from '../../lib/useDraft';
import { beginDriverDossier, setVehicleColor } from '../../services/driverDossier';
import { applyDriver } from '../../services/rides';
import { DRIVER_VEHICLES } from '../mobilidade/driverLabels';
import { cleanPlate, PLATE, type SignupReading } from './signupSteps';

const vehicles = Object.entries(DRIVER_VEHICLES).map(([value, label]) => ({ value, label }));
const PERMIT = [{ value: 'sim', label: t.jaTenho }, { value: 'nao', label: t.aindaNaoTenho }];
const colors = Object.entries(coresDoCarro).map(([value, label]) => ({ value, label }));

function Question({ id, title, hint, error, children }: { id: string; title: string; hint: string; error?: string | null; children: (props: object) => ReactNode }) {
  return <>
    {children({ id, 'aria-label': title, 'aria-describedby': `${id}-dica${error ? ` ${id}-erro` : ''}`, 'aria-invalid': error ? true : undefined, className: simpleInput })}
    <p id={`${id}-dica`} className="mt-2 text-base text-gray-600">{hint}</p>
    {error && <p id={`${id}-erro`} role="alert" className="mt-2 text-base text-red-700">{error}</p>}
  </>;
}

/** The written part, one question per screen. Until it is saved, the answers live in this browser only (lib/useDraft.ts). */
export default function SignupDetails({ reading, onSaved, onExit }: { reading: SignupReading; onSaved: () => void; onExit: () => void }) {
  const { dashboard, dossier, version = '', retentionDays } = reading;
  const { driver, simulation } = dashboard;
  const key = `motorista-cadastro:${dossier ? dossier.id + dossier.status : 'novo'}`;
  const [answers, setAnswers, clear] = useDraft(key, {
    vehicle: driver?.vehicle ?? 'compact', name: dossier?.name ?? '', number: dossier?.number ?? '', model: dossier?.model ?? '',
    plate: dossier?.plate ?? '', color: dossier?.color ?? null, permit: null as string | null,
  });
  // Never kept: the person agrees to the text that is on the screen now
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const set = (change: Partial<typeof answers>) => setAnswers({ ...answers, ...change });
  const badPlate = answers.plate.length === 7 && !PLATE.test(answers.plate) ? t.placaErrada : null;

  const car: FlowStep = {
    id: 'carro', title: t.carro,
    content: <Select label={t.carro} hideLabel options={vehicles} value={answers.vehicle} onChange={vehicle => set({ vehicle })} />,
  };
  const text = (id: 'name' | 'number' | 'model', title: string, hint: string, min: number, max: number, autoComplete = 'off'): FlowStep => ({
    id, title, canContinue: answers[id].trim().length >= min, missing: t.falta[id],
    content: <Question id={`cadastro-${id}`} title={title} hint={hint}>{props =>
      <input {...props} value={answers[id]} maxLength={max} autoComplete={autoComplete} onChange={event => set({ [id]: event.target.value })} />}</Question>,
  });
  // Said before anything else is typed (O35). Who already wrote the number has it
  const permit = answers.permit ?? (answers.number ? 'sim' : null);
  const authorization: FlowStep = {
    id: 'autorizacao', title: t.autorizacao, canContinue: permit === 'sim', missing: permit ? t.falta.semAutorizacao : t.falta.autorizacao,
    content: <div className="space-y-4 text-base text-gray-700">
      <p>{t.autorizacaoDica}</p>
      <Chips legend={t.autorizacao} hideLegend options={PERMIT} value={permit} onChange={value => set({ permit: value })} />
      {permit === 'nao' && <div role="status" className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
        {t.semAutorizacao.map(line => <p key={line}>{line}</p>)}
        <p><Link to="/pro/cadastro" className={`${linkClass} inline-flex min-h-11 items-center`}>{t.outrosServicos}</Link></p>
      </div>}
    </div>,
  };
  const steps: FlowStep[] = simulation ? [car] : [
    ...(dossier ? [] : [authorization]),
    car,
    text('name', t.nome, t.nomeDica, 2, 100, 'name'),
    text('number', t.numero, t.numeroDica, 1, 80),
    text('model', t.modelo, t.modeloDica, 2, 100),
    {
      id: 'plate', title: t.placa, canContinue: PLATE.test(answers.plate), missing: t.falta.plate,
      content: <Question id="cadastro-plate" title={t.placa} hint={t.placaDica} error={badPlate}>{props =>
        <input {...props} value={answers.plate} autoComplete="off" autoCapitalize="characters" onChange={event => set({ plate: cleanPlate(event.target.value) })} />}</Question>,
    },
    {
      id: 'color', title: t.cor, canContinue: !!answers.color, missing: t.falta.color,
      content: <Select label={t.cor} hideLabel options={colors} value={answers.color} onChange={color => set({ color })} />,
    },
    {
      id: 'uso', title: t.uso, canContinue: agreed, missing: t.falta.uso,
      content: <div className="space-y-3 text-base text-gray-700">
        {t.usoTexto.map(line => <p key={line}>{line}</p>)}
        {retentionDays != null && <p>{t.guarda(retentionDays)}</p>}
        {dossier && dossier.status !== 'draft' && <p>{t.pausa}</p>}
        <p><Link to="/legal" className={`${linkClass} inline-flex min-h-11 items-center`}>{t.lerTudo}</Link></p>
        <label className="flex min-h-12 items-start gap-3">
          <input type="checkbox" className="mt-0.5 h-6 w-6 shrink-0" checked={agreed} onChange={event => setAgreed(event.target.checked)} />
          <span>{t.aceito(version)}</span>
        </label>
      </div>,
    },
  ];

  const save = async () => {
    setError(null);
    try {
      if (!driver || driver.vehicle !== answers.vehicle || (simulation && driver.status === 'rejected')) await applyDriver(answers.vehicle);
      if (!simulation) {
        const { name, number, model, plate, color } = answers;
        await setVehicleColor(await beginDriverDossier({ name: name.trim(), number: number.trim(), model: model.trim(), plate }, version), color!);
      }
      clear();
      clearDraft(`${key}:passo`);
      onSaved();
    } catch (reason) {
      setError(reason);
    }
  };
  return <>
    <ErrorAlert error={error} />
    <StepFlow steps={steps} draftKey={key} onFinish={save} finishLabel={simulation ? t.enviarCarro : t.salvar} onExit={onExit} />
  </>;
}
