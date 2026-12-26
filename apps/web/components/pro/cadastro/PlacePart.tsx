import React, { useState } from 'react';
import { meuCadastro } from '../../../copy/trabalho/meuCadastro';
import { useAsync } from '../../../lib/useAsync';
import { listNeighborhoods } from '../../../services/neighborhoods';
import { updateMyProvider } from '../../../services/providers';
import DistrictField from '../../address/DistrictField';
import ErrorAlert from '../../ErrorAlert';
import ActionBar from '../../ui/ActionBar';
import Button from '../../ui/Button';
import { useProvider } from '../proContext';

const t = meuCadastro.lugar;

/** Where the person is: one bairro of São Paulo or one city of the region. It limits nothing, clients only see it (DD246). */
const PlacePart: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { provider, refresh } = useProvider();
  const places = useAsync(listNeighborhoods, 'cadastro-bairros');
  const [answer, setAnswer] = useState<{ id: string; known?: string }>({ id: provider.base_neighborhood_id ?? '' });
  const [state, setState] = useState<'editing' | 'missing' | 'saving' | 'saved'>('editing');
  const [error, setError] = useState<unknown>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (state === 'saving') return;
    setError(null);
    if (!answer.id) {
      setState('missing');
      return;
    }
    setState('saving');
    try {
      await updateMyProvider(provider.id, { base_neighborhood_id: answer.id });
      setState('saved');
      refresh();
      onDone();
    } catch (err) {
      setError(err);
      setState('editing');
    }
  };

  return (
    <form onSubmit={save} noValidate aria-label={meuCadastro.partes.bairros} className="space-y-4">
      <p className="text-base text-gray-700">{t.texto}</p>
      <DistrictField
        id="cad-lugar"
        label={t.rotulo}
        districts={places.data}
        failed={!!places.error}
        value={answer.id}
        known={answer.known}
        error={state === 'missing' ? t.falta : undefined}
        onChange={(id, known) => {
          setAnswer({ id, known });
          setState('editing');
        }}
      />
      <ErrorAlert error={places.error} withAction onRetry={places.reload} />
      <ErrorAlert error={error} />
      {state === 'saved' && <p role="status" className="text-base font-semibold text-green-800">{meuCadastro.nome.salvo}</p>}
      <ActionBar className="-mb-4 rounded-b-2xl">
        <Button variant="simple" type="submit" disabled={state === 'saving'}>
          {state === 'saving' ? meuCadastro.nome.salvando : meuCadastro.nome.salvar}
        </Button>
      </ActionBar>
    </form>
  );
};

export default PlacePart;
