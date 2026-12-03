import { useRef, useState } from 'react';
import { AppError } from '../../lib/errors';
import { useAsync } from '../../lib/useAsync';
import { db, unwrap } from '../../services/client';
import ErrorAlert from '../ErrorAlert';

const OPTIONS = {
  text: 'Texto',
  audio: 'Áudio',
  photo: 'Fotos',
  both: 'Áudio e fotos',
} as const;
type Choice = keyof typeof OPTIONS;
type Study = { available: boolean; choice: Choice | null };
const button = 'rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50';

async function requestMediaStudy(choice?: Choice | 'clear'): Promise<Study> {
  const state = unwrap<Study>(await db().rpc('request_media_study', choice ? { p_choice: choice } : {}));
  if (typeof state.available !== 'boolean' || (state.choice !== null && !Object.hasOwn(OPTIONS, state.choice))) {
    throw new AppError('server_error');
  }
  return state;
}

function MediaPreference({ initial }: { initial: Study }) {
  const [study, setStudy] = useState(initial);
  const [choice, setChoice] = useState<Choice | null>(initial.choice);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<unknown>();
  const pending = useRef(false);

  async function save(next: Choice | 'clear') {
    if (pending.current) return;
    pending.current = true;
    setWorking(true);
    setNotice(null);
    setError(undefined);
    try {
      const result = await requestMediaStudy(next);
      setStudy(result);
      setChoice(result.choice);
      setNotice(next === 'clear' ? 'Preferência removida.' :
        result.available ? 'Preferência registrada.' : 'A pesquisa está indisponível agora.');
    } catch (problem) {
      setError(problem);
    } finally {
      setWorking(false);
      pending.current = false;
    }
  }

  return (
    <fieldset className="space-y-2 rounded-xl border border-gray-200 p-3" disabled={working}>
      <legend className="px-1 text-sm font-semibold text-gray-800">Qual formato ajudaria a descrever seu pedido?</legend>
      {study.available && (
        <>
          <p className="text-sm text-gray-700">Resposta opcional. Registramos somente a opção escolhida.</p>
          <div className="flex flex-wrap gap-3">
            {(Object.keys(OPTIONS) as Choice[]).map(option => (
              <label key={option} className="flex items-center gap-1 text-sm">
                <input type="radio" name="pedido-formato" value={option} checked={choice === option} onChange={() => setChoice(option)} />
                {OPTIONS[option]}
              </label>
            ))}
          </div>
          <button type="button" className={button} disabled={!choice || choice === study.choice}
            onClick={() => choice && void save(choice)}>Registrar preferência</button>
        </>
      )}
      {study.choice && (
        <button type="button" className={`${button} ml-2`} onClick={() => void save('clear')}>Remover preferência</button>
      )}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      <ErrorAlert error={error} />
    </fieldset>
  );
}

export default function RequestMediaStudy({ accountId }: { accountId: string }) {
  const result = useAsync(() => requestMediaStudy(), accountId);
  if (!result.data || (!result.data.available && !result.data.choice)) return null;
  return <MediaPreference initial={result.data} />;
}
