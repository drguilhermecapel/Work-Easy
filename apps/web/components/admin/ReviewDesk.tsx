import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { VERIFICATION_LABELS } from '../../catalog/labels';
import { analise as t } from '../../copy/admin/analise';
import { approvalCheck, entrySteps, setOccupationApproval, setProviderStatus, type AdminDocument, type AdminOccupation, type ProviderDetail } from '../../services/admin';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import ReviewDocument from './ReviewDocument';
import { inputClass } from './styles';
import { Card, Field } from './ui';

/** A favourable decision in one tap: the reason is already written, in sight, and can be changed. */
const Decision: React.FC<{ title: string; children: React.ReactNode; reason: string; label: string; onConfirm: (reason: string) => Promise<unknown>; onDone: () => void }> = ({
  title, children, reason: initial, label, onConfirm, onDone,
}) => {
  const id = useId();
  const [reason, setReason] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    if (!reason.trim()) return setProblem(t.motivoVazio);
    setProblem(null);
    setError(null);
    setBusy(true);
    try {
      await onConfirm(reason);
      // Stays busy: the button goes away when the new status arrives, and a second tap would record it twice
      onDone();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="space-y-3">
        <h3 className="text-lg font-bold text-gray-900">{title}</h3>
        <div className="space-y-1 text-base text-gray-700">{children}</div>
        <Field id={`${id}-motivo`} label={t.motivoHistorico} error={problem}>
          <input id={`${id}-motivo`} type="text" maxLength={500} autoComplete="off" value={reason} onChange={event => setReason(event.target.value)} className={inputClass} />
        </Field>
        <ErrorAlert error={error} />
        <Button variant="simple" disabled={busy} onClick={confirm}>{busy ? t.aguarde : label}</Button>
      </div>
    </Card>
  );
};

const names = (list: AdminOccupation[]) => list.map(item => item.name).join(', ');
const isFace = (doc: AdminDocument) => doc.step === 'documento_selfie';

/**
 * What the team has to do with a registration, on one screen (plan QT-06): the files to check side by side, then the
 * approval of the registration, then the release of each occupation. The database checks every decision again.
 */
const ReviewDesk: React.FC<{ detail: ProviderDetail; onChanged: () => void }> = ({ detail, onChanged }) => {
  const { provider, occupations, documents, plan } = detail;
  const heading = useRef<HTMLHeadingElement>(null);
  const [message, setMessage] = useState<{ text: string } | null>(null);
  // What was to check when the screen opened stays in sight after the decision: the selfie is compared with the document
  const [shown, setShown] = useState<string[]>([]);
  const submitted = documents.filter(doc => doc.status === 'submitted');
  const fresh = submitted.filter(doc => !shown.includes(doc.id));
  if (fresh.length > 0) setShown([...shown, ...fresh.map(doc => doc.id)]);
  const checkingFace = documents.some(doc => isFace(doc) && shown.includes(doc.id));
  const visible = documents
    .filter(doc => shown.includes(doc.id) || (checkingFace && isFace(doc) && doc.status === 'accepted'))
    .sort((a, b) => Number(isFace(b)) - Number(isFace(a)) || (a.part ?? '').localeCompare(b.part ?? ''));

  // The button that had the focus is gone with the decision
  useLayoutEffect(() => {
    if (message) heading.current?.focus();
  }, [message]);

  const done = (text: string) => { setMessage({ text }); onChanged(); };

  const eligible = (item: AdminOccupation) => !item.approved && approvalCheck(item, documents, plan).ok;
  const unverified = (item: AdminOccupation) => item.registry_status === 'informed';
  const first = provider.status === 'draft' || provider.status === 'pending_review';
  const joining = occupations.filter(eligible);
  const staying = occupations.filter(item => !item.approved && !eligible(item));
  const entryMissing = entrySteps(occupations, documents, plan);
  const canApprove = first && (entryMissing.length === 0 || joining.length > 0);
  // An informed registry is checked in the council first, and an approval taken back needs a reason of its own:
  // those releases stay in the occupation's card
  const releases = provider.status === 'approved' ? joining.filter(item => !unverified(item) && item.withdrawn === undefined) : [];
  if (!first && visible.length === 0 && releases.length === 0 && !message) return null;

  return (
    <section aria-labelledby="analise-titulo" className="space-y-4">
      <div className="space-y-1">
        <h2 id="analise-titulo" ref={heading} tabIndex={-1} className="text-lg font-bold text-gray-900 focus:outline-hidden">{t.titulo}</h2>
        <p className="text-base text-gray-600">{submitted.length === 0 ? t.nadaAConferir : checkingFace ? `${t.compare} ${t.registrado}` : t.registrado}</p>
        <p role="status" className="text-base font-semibold text-green-800">{message?.text}</p>
      </div>
      {visible.length > 0 && (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {visible.map(doc => <ReviewDocument key={doc.id} document={doc} onDecided={done} />)}
        </div>
      )}
      {canApprove && (
        <Decision title={t.aprovarTitulo} reason={t.aprovarMotivo} label={t.aprovar} onConfirm={reason => setProviderStatus(provider.id, 'approved', reason)} onDone={() => done(t.aprovado)}>
          <p>{joining.length > 0 ? t.entramJunto(names(joining)) : t.nenhumaEntra}</p>
          {staying.length > 0 && <p>{t.ficam(names(staying))}</p>}
          {joining.some(unverified) && <p className="font-semibold text-amber-800">{t.registroSoInformado(names(joining.filter(unverified)))}</p>}
        </Decision>
      )}
      {first && !canApprove && <p className="text-base text-gray-700">{t.aindaNaoAprova(entryMissing.map(step => VERIFICATION_LABELS[step] ?? step).join('; '))}</p>}
      {releases.map(item => (
        <Decision
          key={item.occupation_slug}
          title={t.liberarTitulo(item.name)}
          reason={t.liberarMotivo}
          label={t.liberar(item.name)}
          onConfirm={reason => setOccupationApproval(provider.id, item.occupation_slug, true, reason)}
          onDone={() => done(t.liberada(item.name))}
        >
          <p>{t.liberarExplica}</p>
        </Decision>
      ))}
    </section>
  );
};

export default ReviewDesk;
