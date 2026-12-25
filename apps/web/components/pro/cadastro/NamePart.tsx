import React, { useRef, useState } from 'react';
import { meuCadastro } from '../../../copy/trabalho/meuCadastro';
import { clearDraft, readDraft, writeDraft } from '../../../lib/useDraft';
import { updateMyProvider } from '../../../services/providers';
import ErrorAlert from '../../ErrorAlert';
import FieldError from '../../FieldError';
import ActionBar from '../../ui/ActionBar';
import Button from '../../ui/Button';
import { simpleInput, simpleLabel } from '../../ui/classes';
import { useProvider } from '../proContext';
import { showField } from './registration';

const t = meuCadastro.nome;

interface Answers {
  name: string;
  bio: string;
  requests: boolean;
}

/** What the clients read about the person, and whether new requests of clients arrive. */
const NamePart: React.FC = () => {
  const { provider, refresh } = useProvider();
  const draft = `cadastro-nome:${provider.id}`;
  const inForce: Answers = { name: provider.display_name, bio: provider.bio ?? '', requests: provider.accepts_platform_requests };
  const [answers, setAnswers] = useState<Answers>(() => readDraft<Answers>(draft) ?? inForce);
  const [state, setState] = useState<'editing' | 'saving' | 'saved'>('editing');
  const [noName, setNoName] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const nameField = useRef<HTMLInputElement>(null);

  const change = (answer: Partial<Answers>) => {
    const next = { ...answers, ...answer };
    setAnswers(next);
    // Leaving without saving, or a reload, does not lose what was typed
    writeDraft(draft, next);
    setState('editing');
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (state === 'saving') return;
    setError(null);
    if (answers.name.trim().length < 2) {
      setNoName(true);
      showField(nameField.current);
      return;
    }
    setState('saving');
    try {
      await updateMyProvider(provider.id, { display_name: answers.name, bio: answers.bio, accepts_platform_requests: answers.requests });
      clearDraft(draft);
      setState('saved');
      refresh();
    } catch (err) {
      setError(err);
      setState('editing');
    }
  };

  // Also on a later visit, when the fields open with what was typed and left behind
  const unsaved = state === 'editing' && (Object.keys(inForce) as Array<keyof Answers>).some(key => answers[key] !== inForce[key]);

  return (
    <form onSubmit={save} noValidate aria-label={meuCadastro.partes.nome} className="space-y-5">
      <div>
        <label htmlFor="cad-nome" className={simpleLabel}>{t.nome}</label>
        <input
          ref={nameField}
          id="cad-nome"
          className={simpleInput}
          autoComplete="name"
          maxLength={120}
          value={answers.name}
          aria-invalid={noName ? true : undefined}
          aria-describedby={`cad-nome-dica${noName ? ' cad-nome-erro' : ''}`}
          onChange={event => {
            change({ name: event.target.value });
            setNoName(false);
          }}
        />
        <p id="cad-nome-dica" className="mt-1 text-base text-gray-600">{t.nomeDica}</p>
        {noName && <FieldError id="cad-nome-erro">{t.nomeErro}</FieldError>}
      </div>
      <div>
        <label htmlFor="cad-bio" className={simpleLabel}>{t.apresentacao}</label>
        <textarea
          id="cad-bio"
          className={simpleInput}
          rows={4}
          maxLength={2000}
          value={answers.bio}
          aria-describedby="cad-bio-dica"
          onChange={event => change({ bio: event.target.value })}
        />
        <p id="cad-bio-dica" className="mt-1 text-base text-gray-600">{t.apresentacaoDica}</p>
      </div>
      <div>
        <label className="flex min-h-12 items-center gap-3 text-base font-semibold text-gray-800">
          <input
            type="checkbox"
            className="h-6 w-6 shrink-0"
            checked={answers.requests}
            aria-describedby="cad-receber-dica"
            onChange={event => change({ requests: event.target.checked })}
          />
          {t.receber}
        </label>
        <p id="cad-receber-dica" className="mt-1 text-base text-gray-600">{t.receberDica}</p>
      </div>
      <ActionBar className="-mb-4 rounded-b-2xl">
        <ErrorAlert error={error} />
        {unsaved && !error && <p className="text-base text-gray-700">{t.faltaSalvar}</p>}
        {state === 'saved' && <p role="status" className="text-base font-semibold text-green-800">{t.salvo}</p>}
        <Button type="submit" variant="simple" disabled={state === 'saving'}>{state === 'saving' ? t.salvando : t.salvar}</Button>
      </ActionBar>
    </form>
  );
};

export default NamePart;
