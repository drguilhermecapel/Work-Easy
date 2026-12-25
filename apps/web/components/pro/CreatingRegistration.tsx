import React, { useEffect, useRef, useState } from 'react';
import { kit } from '../../copy/comum/kit';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import Button from '../ui/Button';

/** How long the documents may take to open after the registration exists. */
const LATE_MS = 6000;

/**
 * What stands between the last answer and the first document. `start` runs once, as soon as this is on the screen.
 * The next screen opens when the account is read again; when that takes too long, `onGoOn` asks for it once more.
 */
const CreatingRegistration: React.FC<{ start?: () => void; created: boolean; onGoOn: () => void }> = ({ start, created, onGoOn }) => {
  const started = useRef(false);
  const [late, setLate] = useState(false);

  useEffect(() => {
    if (!start || started.current) return;
    started.current = true;
    start();
  }, [start]);

  useEffect(() => {
    if (!created) return;
    const timer = window.setTimeout(() => setLate(true), LATE_MS);
    return () => window.clearTimeout(timer);
  }, [created]);

  return (
    <div className="space-y-4 py-6">
      <p role="status" className="text-base text-gray-800">{late ? t.criado : t.criando}</p>
      {late && <Button variant="simple" onClick={onGoOn}>{kit.next}</Button>}
    </div>
  );
};

export default CreatingRegistration;
