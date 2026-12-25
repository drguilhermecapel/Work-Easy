import React, { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { flushSync } from 'react-dom';
import ErrorAlert from '../ErrorAlert';
import FieldError from '../FieldError';
import Button from '../ui/Button';
import LinkButton from '../ui/LinkButton';
import Select from '../ui/Select';
import { simpleInput, simpleLabel } from '../ui/classes';
import { simpleScope } from '../ui/simpleScope';
import { cidade as t } from '../../copy/cliente/cidade';
import { registerCityInterest } from '../../services/cityInterest';

// Plan SC-07: "Não é de São Paulo?" opens, in place, the question of the city. The database only adds 1 to the city's
// counter, and the conversation ends there: nobody sends a notice, so none is offered and no account is asked for.

const UFS = Object.keys(t.estados) as Array<keyof typeof t.estados>;
const UF_OPTIONS = UFS.map(uf => ({ value: uf, label: `${t.estados[uf]} (${uf})` }));

/** `onOpen` tells the screen around it that this question is open, so that it puts its own main button away. */
const CityInterest: React.FC<{ onOpen?: (open: boolean) => void }> = ({ onOpen }) => {
  const [open, setOpen] = useState(false);
  const [uf, setUf] = useState('');
  const [city, setCity] = useState('');
  const [answer, setAnswer] = useState('');
  /** "Anotar" was tapped with something missing: each field says what. */
  const [early, setEarly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const linkRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  const noState = uf === '';
  const noCity = city.trim().length < 2;

  // Going to another screen closes it too
  useEffect(() => {
    if (!open) return undefined;
    onOpen?.(true);
    return () => onOpen?.(false);
  }, [open, onOpen]);

  /** What was touched left the screen: who listens to it goes on from what took its place. */
  const focusOn = (selector: string) => boxRef.current?.querySelector<HTMLElement>(selector)?.focus();

  const toggle = (next: boolean) => {
    flushSync(() => {
      setOpen(next);
      setAnswer('');
      setEarly(false);
      setError(null);
    });
    if (next) {
      focusOn('h2');
      // The link is at the foot of the page, where the bars of the site would cover what opens
      boxRef.current?.scrollIntoView?.({ block: 'start' });
    } else {
      linkRef.current?.focus();
    }
  };

  const register = async () => {
    if (busy) return;
    if (noState || noCity) {
      flushSync(() => setEarly(true));
      focusOn('[aria-invalid="true"]');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { served } = await registerCityInterest(uf, city);
      flushSync(() => setAnswer(served ? t.servida : t.honesto));
      focusOn('[role="status"]');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <LinkButton
        ref={linkRef}
        onClick={() => toggle(true)}
        className="inline-flex items-center gap-2 text-base font-medium underline-offset-2"
        aria-expanded="false"
      >
        <MapPin size={16} aria-hidden="true" /> {t.abrir}
      </LinkButton>
    );
  }

  return (
    // Not a <form>: the request around it is one already
    <section ref={boxRef} aria-label={t.titulo} className={`${simpleScope} space-y-4 rounded-2xl border border-gray-100 bg-white p-5`}>
      {answer ? (
        <p role="status" tabIndex={-1} className="text-base text-gray-800 focus:outline-hidden">
          {answer}
        </p>
      ) : (
        <>
          <h2 tabIndex={-1} className="text-lg font-bold text-gray-800 focus:outline-hidden">
            {t.titulo}
          </h2>
          <Select label={t.estado} options={UF_OPTIONS} value={uf || null} onChange={setUf} error={early && noState ? t.faltaEstado : null} />
          <div>
            <label htmlFor="cidade-nome" className={simpleLabel}>
              {t.cidade}
            </label>
            <input
              id="cidade-nome"
              className={simpleInput}
              autoComplete="address-level2"
              enterKeyHint="done"
              maxLength={60}
              placeholder={t.cidadeAjuda}
              aria-invalid={early && noCity ? true : undefined}
              aria-describedby={early && noCity ? 'cidade-nome-erro' : undefined}
              value={city}
              onChange={event => setCity(event.target.value)}
              onKeyDown={event => {
                if (event.key !== 'Enter') return;
                // Enter would answer the question of the request around this one
                event.preventDefault();
                void register();
              }}
            />
            {early && noCity && <FieldError id="cidade-nome-erro">{t.faltaCidade}</FieldError>}
          </div>
          <p className="text-base text-gray-600">{t.semDado}</p>
          <ErrorAlert error={error} />
          <Button variant="simple" disabled={busy} onClick={() => void register()}>
            {busy ? t.registrando : t.registrar}
          </Button>
        </>
      )}
      <Button variant="simpleSecondary" onClick={() => toggle(false)}>
        {t.fechar}
      </Button>
    </section>
  );
};

export default CityInterest;
