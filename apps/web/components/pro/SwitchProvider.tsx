import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { stillAt } from '../../lib/whenHere';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';

// A browser can keep a client session even when a different account is active in Gmail.
// Never look up another login, transfer a registration or remove the current waiting entry.
const SwitchProvider: React.FC = () => {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (auth.mode !== 'backend' || !auth.authUser || auth.provider || auth.providerError) return null;
  const email = auth.authUser.email;
  const phone = auth.authUser.phone;
  const label = email?.replace(/^(.{1,3})[^@]*@/, '$1…@') || (phone ? '••••' + phone.slice(-4) : '');
  const change = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await auth.signOut('local');
      // Protected pages already return through RequireSession. Registration is public.
      if (location.pathname === '/pro/cadastro' && stillAt(location.key)) {
        navigate('/entrar?next=' + encodeURIComponent('/pro/ganhos#conta'), { replace: true });
      }
    } catch (reason) {
      setError(reason);
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 text-base text-gray-800">
      <p className="font-semibold">{t.outraConta}</p>
      {label && <p className="break-words">{t.sessao(label)}</p>}
      <ErrorAlert error={error} />
      <Button variant="simpleSecondary" disabled={busy} onClick={() => void change()}>{t.trocar}</Button>
    </div>
  );
};

export default SwitchProvider;
