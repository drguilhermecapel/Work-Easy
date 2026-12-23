import { useState } from 'react';
import { Link } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import Button from '../../components/ui/Button';
import { simpleButton } from '../../components/ui/classes';
import { cadastro as t } from '../../copy/corrida/cadastro';
import { previsao } from '../../copy/trabalho/previsao';
import { dayInWords } from '../../lib/dayInWords';
import { reopenDriverDossier } from '../../services/driverDossier';
import { PHOTOS, type SignupReading, type SignupState } from './signupSteps';

/** After sending: the expected date, what to correct, or the way to drive. */
export default function SignupStatus({ state, reading, onChanged, onDetails }: {
  state: Exclude<SignupState, 'fechado' | 'carro' | 'dados' | 'fotos'>; reading: SignupReading; onChanged: () => void; onDetails: () => void;
}) {
  const { due, dossier } = reading;
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const reopen = async () => {
    setBusy(true);
    setError(null);
    try {
      await reopenDriverDossier(dossier!.id);
      onChanged();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };
  const title = (text: string) => <h2 tabIndex={-1} className="text-2xl font-bold text-gray-800 focus:outline-hidden">{text}</h2>;
  if (state === 'analise') return <section className="space-y-4">
    {title(t.analise)}
    <p>{t.analiseTexto}</p>
    {due?.due_on && <p className="font-semibold">{due.late ? previsao.passou : previsao.ate(dayInWords(due.due_on))}</p>}
    <p>{t.voltarAqui}</p>
    <Button variant="simple" onClick={onChanged}>{t.atualizar}</Button>
  </section>;
  if (state === 'devolvido') {
    const refused = PHOTOS.filter(kind => due?.refused.includes(kind));
    return <section className="space-y-4">
      {title(t.devolvido)}
      {dossier?.reason && <p className="rounded-xl bg-amber-50 p-3 text-amber-950">{t.motivo(dossier.reason)}</p>}
      {!due?.can_reopen ? <p>{t.recomecar}</p> : refused.length ? <>
        <p>{t.refazer}</p>
        <ul className="list-disc space-y-1 pl-6 font-semibold">{refused.map(kind => <li key={kind}>{t.fotos[kind].nome}</li>)}</ul>
      </> : <p>{t.soDados}</p>}
      <ErrorAlert error={error} />
      <Button variant="simple" disabled={busy} onClick={() => due?.can_reopen ? void reopen() : onDetails()}>{due?.can_reopen ? t.corrigir : t.comecarDeNovo}</Button>
    </section>;
  }
  const approved = state === 'aprovado';
  return <section className="space-y-4">
    {title(approved ? t.aprovado : t.vencido)}
    <p>{approved ? t.aprovadoTexto : t.vencidoTexto}</p>
    {approved && <Link to="/motorista" className={simpleButton}>{t.dirigir}</Link>}
    {(!approved || !reading.dashboard.simulation) && <Button variant={approved ? 'simpleSecondary' : 'simple'} onClick={onDetails}>{t.atualizarDocumentos}</Button>}
  </section>;
}
