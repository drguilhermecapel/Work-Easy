import React, { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { DOCUMENT_PART_LABELS, VERIFICATION_LABELS } from '../../catalog/labels';
import { analise as t } from '../../copy/admin/analise';
import { createDocumentUrl, fetchDocumentImage, isImagePath, reviewDocument, SIGNED_URL_SECONDS, type AdminDocument } from '../../services/admin';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import Chips from '../ui/Chips';
import { formatDateTime } from './format';
import { DOCUMENT_STATUS_LABELS, DOCUMENT_STATUS_STYLES } from './labels';
import { OTHER_REASON, reviewReasonsFor } from './reviewReasons';
import { inputClass, linkClass } from './styles';
import { Badge, Card, Field } from './ui';

/** Why the document goes back: a ready reason, or a text of one's own. */
const ReturnForm: React.FC<{ document: AdminDocument; onReturn: (reason: string) => Promise<void>; onCancel: () => void }> = ({ document: doc, onReturn, onCancel }) => {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reasons = reviewReasonsFor(doc.step);
  const other = choice === OTHER_REASON;

  useEffect(() => form.current?.querySelector('input')?.focus(), []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const reason = other ? text.trim() : reasons.find(item => item.id === choice)?.text;
    if (!reason) return setProblem(other ? t.escrevaMotivo : t.escolhaMotivo);
    setBusy(true);
    await onReturn(reason);
    setBusy(false);
  };

  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-3">
      <Chips
        legend={t.motivoTitulo}
        options={reasons.map(item => ({ value: item.id, label: item.label }))}
        value={choice}
        onChange={value => { setChoice(value); setProblem(null); }}
        error={other ? null : problem}
      />
      {other ? (
        <Field id={`${id}-texto`} label={t.motivoTexto} hint={t.motivoAviso} error={problem}>
          <textarea id={`${id}-texto`} rows={3} maxLength={500} value={text} onChange={event => setText(event.target.value)} className={inputClass} />
        </Field>
      ) : choice && <p className="text-base text-gray-700">{reasons.find(item => item.id === choice)?.text}</p>}
      <Button type="submit" variant="simple" disabled={busy}>{busy ? t.aguarde : t.confirmarDevolucao}</Button>
      <Button variant="simpleSecondary" disabled={busy} onClick={onCancel}>{t.cancelar}</Button>
    </form>
  );
};

/**
 * One document in the review: the file on the page, "Aceitar" in one tap and "Devolver" with a ready reason. Every
 * opening goes through createDocumentUrl, which records it first. The photo and the selfie open by themselves; other
 * files on request. "Aceitar" waits until the file was in front of the administrator.
 */
const ReviewDocument: React.FC<{ document: AdminDocument; onDecided: (message: string) => void }> = ({ document: doc, onDecided }) => {
  const label = (doc.part && DOCUMENT_PART_LABELS[doc.part]) || (VERIFICATION_LABELS[doc.step] ?? doc.step);
  const image = isImagePath(doc.storage_path);
  const automatic = image && doc.step === 'documento_selfie';
  const hintId = useId();
  const [url, setUrl] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [opening, setOpening] = useState(automatic);
  const [seen, setSeen] = useState(false);
  const [returning, setReturning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const started = useRef(false);
  const returnButton = useRef<HTMLButtonElement>(null);

  const open = async () => {
    setOpening(true);
    setError(null);
    try {
      const address = await createDocumentUrl(doc.storage_path);
      const blob = image ? await fetchDocumentImage(address) : null;
      setUrl(address);
      setPreview(blob && URL.createObjectURL(blob));
    } catch (err) {
      setError(err);
    } finally {
      setOpening(false);
    }
  };

  // Once per visit: each opening leaves an entry in the audit
  useEffect(() => {
    if (!automatic || started.current) return;
    started.current = true;
    void open();
  });
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  // The address expires: the link goes away with it and "Ver arquivo" comes back
  useEffect(() => {
    if (!url) return;
    const timer = setTimeout(() => setUrl(null), SIGNED_URL_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [url]);

  const decide = async (accept: boolean, reason?: string) => {
    setBusy(true);
    setError(null);
    try {
      await reviewDocument(doc.id, accept, reason);
      setReturning(false);
      // Stays busy: the buttons go away when the new status arrives
      onDecided(accept ? t.aceito(label) : t.devolvido(label));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-gray-900">{label}</h3>
          <Badge className={DOCUMENT_STATUS_STYLES[doc.status]}>{DOCUMENT_STATUS_LABELS[doc.status]}</Badge>
        </div>
        <p className="text-sm text-gray-600">{t.enviadoEm(formatDateTime(doc.created_at))}</p>
        {preview && (
          <img src={preview} alt={label} onLoad={() => setSeen(true)} onError={() => setPreview(null)} className="max-h-96 w-full rounded-xl bg-gray-50 object-contain" />
        )}
        {opening && <p role="status" className="text-base text-gray-600">{t.carregando}</p>}
        {!url && !opening && <Button variant="simpleSecondary" aria-label={`${t.verArquivo}: ${label}`} onClick={open}>{t.verArquivo}</Button>}
        {url && !preview && <p className="text-base text-gray-600">{t.semPrevia}</p>}
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" onClick={() => setSeen(true)} className={`${linkClass} inline-flex min-h-11 items-center gap-1 text-base`}>
            {t.novaAba} <ExternalLink size={16} aria-hidden="true" /><span className="sr-only">: {label}</span>
          </a>
        )}
        <ErrorAlert error={error} />
        {doc.status === 'submitted' && (returning
          ? <ReturnForm
              document={doc}
              onReturn={reason => decide(false, reason)}
              onCancel={() => { setReturning(false); requestAnimationFrame(() => returnButton.current?.focus()); }}
            />
          : <>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="simple" disabled={busy || !seen} aria-label={`${t.aceitar}: ${label}`} aria-describedby={seen ? undefined : hintId} onClick={() => decide(true)}>
                {busy ? t.aguarde : t.aceitar}
              </Button>
              <Button ref={returnButton} variant="simpleSecondary" disabled={busy} aria-label={`${t.devolver}: ${label}`} onClick={() => setReturning(true)}>{t.devolver}</Button>
            </div>
            {!seen && !opening && <p id={hintId} className="text-base text-gray-600">{t.abraAntes}</p>}
          </>)}
      </div>
    </Card>
  );
};

export default ReviewDocument;
