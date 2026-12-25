import React, { useLayoutEffect, useRef, useState } from 'react';
import { Camera, FileText, FileUp } from 'lucide-react';
import { documentos as t } from '../../copy/trabalho/documentos';
import { AppError } from '../../lib/errors';
import { STILL_TOO_LARGE_MESSAGE, UNPREPARED_PHOTO_MESSAGE } from '../../lib/imageMetadata';
import { captureFile, pickFile, type CaptureFacing } from '../../platform/files';
import { DOCUMENT_MAX_BYTES, DOCUMENT_TYPES } from '../../services/providers';
import ErrorAlert from '../ErrorAlert';
import FieldError from '../FieldError';
import Button from '../ui/Button';

const PHOTOS = Object.keys(DOCUMENT_TYPES).filter(type => type.startsWith('image/'));

/** Phones and tablets open the camera; a computer ignores the request and opens the list of files. */
const opensCamera = (): boolean => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches === true;

/**
 * One document of the registration (plan QT-04): takes the photo or chooses the file, shows it, and sends it only
 * after "Usar esta". A refused file or a failed upload is told here, next to the step, and the choice is kept.
 */
const DocumentCapture: React.FC<{
  /** For the ids of this step. */
  id: string;
  facing?: CaptureFacing;
  /** Only a photo makes sense (the selfie); otherwise a PDF is accepted too. */
  photoOnly?: boolean;
  /** A document that is downloaded, not photographed: the list of files comes first. */
  fileFirst?: boolean;
  /** Runs before the chooser opens; false keeps it closed (a consent still to be given). */
  allowed?: () => boolean;
  /** Who sees the file and for how long. */
  privacy?: string;
  /** Other limits than those of a provider's document, with the words that tell them. */
  limits?: { types: readonly string[]; maxBytes: number; wrongType: string; tooLarge: string };
  onAccept: (file: File) => Promise<void>;
}> = ({ id, facing = 'environment', photoOnly = false, fileFirst = false, allowed, privacy = t.privacidade, limits, onAccept }) => {
  const [chosen, setChosen] = useState<{ file: File; url: string; fromCamera: boolean } | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const url = chosen?.url;
  useLayoutEffect(() => {
    if (!url) return;
    question.current?.focus({ preventScroll: true });
    // Only from the top of the photo on does a small screen show it together with the question and both answers
    preview.current?.scrollIntoView?.({ block: 'start' });
    return () => URL.revokeObjectURL(url);
  }, [url]);

  const types = limits?.types ?? (photoOnly ? PHOTOS : Object.keys(DOCUMENT_TYPES));
  const camera = opensCamera();

  const choose = async (fromCamera: boolean) => {
    if (allowed && !allowed()) return;
    const file = fromCamera ? await captureFile({ accept: (limits?.types ?? PHOTOS).join(','), facing }) : await pickFile({ accept: types.join(',') });
    if (!file) return;
    setError(null);
    if (!types.includes(file.type) || file.size === 0) {
      setProblem(limits?.wrongType ?? (photoOnly ? t.tipoErradoFoto : t.tipoErrado));
      return;
    }
    // The sending makes a photo smaller by lowering its quality, which a PNG does not have
    if (file.size > (limits?.maxBytes ?? DOCUMENT_MAX_BYTES) && (!file.type.startsWith('image/') || file.type === 'image/png')) {
      setProblem(limits?.tooLarge ?? t.grande);
      return;
    }
    setProblem(null);
    setUnreadable(false);
    setChosen({ file, url: URL.createObjectURL(file), fromCamera });
  };

  const send = async () => {
    if (!chosen || sending || (allowed && !allowed())) return;
    setSending(true);
    setError(null);
    setProblem(null);
    try {
      await onAccept(chosen.file);
      setChosen(null);
    } catch (err) {
      // The general message offers a PDF, which a selfie cannot be
      if (photoOnly && err instanceof AppError && [UNPREPARED_PHOTO_MESSAGE, STILL_TOO_LARGE_MESSAGE].includes(err.message)) setProblem(t.fotoRuim);
      else setError(err);
    } finally {
      setSending(false);
    }
  };

  const message = problem && <FieldError id={`${id}-erro`}>{problem}</FieldError>;

  if (chosen) {
    const photo = chosen.file.type.startsWith('image/');
    return (
      <div ref={preview} className="space-y-4">
        {photo && !unreadable ? (
          // A fixed height: the buttons do not move when the photo finishes opening
          <img src={chosen.url} alt={t.previa} className="h-80 max-h-[50dvh] w-full rounded-xl bg-gray-50 object-contain" onError={() => setUnreadable(true)} />
        ) : (
          <p className="flex items-center gap-2 rounded-xl bg-gray-50 p-4 text-base text-gray-800 break-words">
            <FileText size={20} className="shrink-0 text-primary" aria-hidden="true" /> {t.semPrevia(chosen.file.name)}
          </p>
        )}
        {/* What went wrong takes the place of the question, so that the button to try again stays on a small screen */}
        {message}
        <ErrorAlert error={error} />
        {!problem && !error && (
          <p ref={question} tabIndex={-1} className="text-base font-semibold text-gray-800">{photo ? t.ficouBoa : t.arquivoCerto}</p>
        )}
        <div className="space-y-2">
          <Button variant="simple" disabled={sending} onClick={() => void send()}>
            {sending ? t.enviando : photo ? t.usar : t.usarArquivo}
          </Button>
          <Button variant="simpleSecondary" disabled={sending} onClick={() => void choose(chosen.fromCamera)}>
            {chosen.fromCamera ? t.tirarOutra : t.escolherOutro}
          </Button>
        </div>
      </div>
    );
  }
  const fromFiles = (
    <Button
      variant={camera && !fileFirst ? 'simpleSecondary' : 'simple'}
      aria-describedby={problem ? `${id}-erro` : undefined}
      onClick={() => void choose(false)}
    >
      <FileUp size={20} aria-hidden="true" /> {t.arquivo}
    </Button>
  );
  return (
    <div className="space-y-2">
      {fileFirst && fromFiles}
      {camera && (
        <Button variant={fileFirst ? 'simpleSecondary' : 'simple'} aria-describedby={problem ? `${id}-erro` : undefined} onClick={() => void choose(true)}>
          <Camera size={20} aria-hidden="true" /> {t.camera}
        </Button>
      )}
      {!fileFirst && fromFiles}
      {message}
      <p className="text-base text-gray-600">{privacy}</p>
    </div>
  );
};

export default DocumentCapture;
