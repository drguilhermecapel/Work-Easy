import { useEffect, useState } from 'react';
import { ganhos } from '../../copy/trabalho/ganhos';
import { openExternalLink } from '../../platform/external';
import { getVerificationSteps, type VerificationSteps } from '../../services/proBilling';
import Button from '../ui/Button';
import { Link } from 'react-router-dom';
import { cardClassRoomy, simpleSecondaryButton } from '../ui/classes';

const t = ganhos.conta;

// Fetch only at the owner's request. The links stay out of the DOM, storage and polling results.
export default function VerificationStepsPanel() {
  const [result, setResult] = useState<VerificationSteps | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), 60_000);
    return () => window.clearTimeout(timer);
  }, [result]);

  const check = async () => {
    setBusy(true);
    setFailed(false);
    setResult(null);
    try {
      setResult(await getVerificationSteps());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={cardClassRoomy + ' space-y-3'} aria-label={t.verificar}>
      <p role="status" className="text-base text-gray-700">
        {failed ? t.falha : result?.wait ? t.aguardar : !result ? t.preparando :
          result.links.length ? t.documentos : result.support ? t.suporte : t.emAnalise}
      </p>
      {result?.links.map((url, index) => (
        <Button key={index} variant="simple" onClick={() => { openExternalLink(url); setResult(null); }}>
          {t.abrir(index + 1)}
        </Button>
      ))}
      {result?.support && <>
        {result.links.length > 0 && <p className="text-base">{t.suporte}</p>}
        <Link to="/sac" className={simpleSecondaryButton}>{t.falar}</Link>
      </>}
      <Button variant="simple" disabled={busy} onClick={check}>{busy ? t.consultando : t.verificar}</Button>
    </section>
  );
}
