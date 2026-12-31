import React, { useLayoutEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { findOccupation } from '../../../catalog';
import { cidade } from '../../../copy/cliente/cidade';
import { falha } from '../../../copy/comum/falha';
import { meuCadastro } from '../../../copy/trabalho/meuCadastro';
import { AppError } from '../../../lib/errors';
import { useAsync } from '../../../lib/useAsync';
import { correctRegistry } from '../../../services/providerRegistry';
import { listMyOccupations } from '../../../services/providers';
import ErrorAlert from '../../ErrorAlert';
import FieldError from '../../FieldError';
import PageStatus from '../../PageStatus';
import ActionBar from '../../ui/ActionBar';
import Button from '../../ui/Button';
import Select from '../../ui/Select';
import { simpleInput, simpleLabel } from '../../ui/classes';
import { useLateNotice } from '../../ui/useLateNotice';
import { useProvider } from '../proContext';
import { REGISTRATION, showField } from './registration';

const t = meuCadastro.registro;
const STATES = Object.entries(cidade.estados).map(([value, label]) => ({ value, label }));

/** The registry number the team refused, to be corrected and sent again. */
const RegistryPart: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { provider } = useProvider();
  const data = useAsync(() => listMyOccupations(provider.id), provider.id);
  // null = as it was sent
  const [typed, setTyped] = useState<string | null>(null);
  const [state, setState] = useState<string | null>(null);
  /** "Enviar de novo" was tapped: from then on each field says what it lacks. */
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  /** What was sent last and came back refused: a number the team had refused before. */
  const [refusedBefore, setRefusedBefore] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const late = useLateNotice();
  const field = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (sent) title.current?.focus();
  }, [sent]);

  if (sent) {
    return (
      <>
        <h3 ref={title} tabIndex={-1} className="text-base font-semibold text-green-800 focus:outline-hidden">{t.recebidoTitulo}</h3>
        <p className="text-base text-gray-700">{t.recebidoTexto}</p>
        <Button variant="simple" onClick={onDone}>{t.pronto}</Button>
      </>
    );
  }
  if (!data.data) {
    return data.error ? <ErrorAlert error={data.error} withAction onRetry={data.reload} /> : <PageStatus />;
  }
  const refused = data.data.find(item => item.registry_status === 'rejected');
  // Only a refusal leads here: without one, the registration itself says what to do
  if (!refused) return <Navigate to={REGISTRATION} replace />;

  const number = typed ?? refused.registry_number ?? '';
  const uf = state ?? refused.registry_uf;
  // The database ignores the same number again, so sending it would change nothing
  const same = number.trim() === refused.registry_number && uf === refused.registry_uf;
  const asked = `${number.trim()} ${uf}`;
  const numberError = !number.trim() ? t.numeroErro : same ? t.igualErro : asked === refusedBefore ? t.jaRecusadoErro : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    setError(null);
    if (numberError) showField(field.current);
    if (numberError || !uf || sending) return;
    setSending(true);
    try {
      const status = await correctRegistry(provider.id, refused.occupation_slug, { number, uf });
      if (status === 'rejected') {
        setRefusedBefore(asked);
        showField(field.current);
        late.failed(falha.oQue.registro, new AppError('invalid_input', { message: t.jaRecusadoErro }));
      } else setSent(true);
    } catch (err) {
      setError(err);
      late.failed(falha.oQue.registro, err);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate aria-label={meuCadastro.partes.registro} className="space-y-5">
      <p className="text-base text-gray-700">{t.texto(findOccupation(refused.occupation_slug)?.name ?? refused.occupation_slug)}</p>
      <div>
        <label htmlFor="cad-registro" className={simpleLabel}>{t.numero}</label>
        <input
          ref={field}
          id="cad-registro"
          className={simpleInput}
          autoComplete="off"
          maxLength={40}
          value={number}
          aria-invalid={tried && numberError ? true : undefined}
          aria-describedby={tried && numberError ? 'cad-registro-erro' : undefined}
          onChange={event => setTyped(event.target.value)}
        />
        {tried && numberError && <FieldError id="cad-registro-erro">{numberError}</FieldError>}
      </div>
      <Select label={t.estado} options={STATES} value={uf} error={tried && !uf ? t.estadoErro : null} onChange={setState} />
      <ActionBar className="-mb-4 rounded-b-2xl">
        <ErrorAlert error={error} />
        <Button type="submit" variant="simple" disabled={sending}>{sending ? t.enviando : t.enviar}</Button>
      </ActionBar>
    </form>
  );
};

export default RegistryPart;
