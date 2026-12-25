import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import ErrorAlert from '../../components/ErrorAlert';
import DocumentCapture from '../../components/pro/DocumentCapture';
import Button from '../../components/ui/Button';
import { simpleScope } from '../../components/ui/simpleScope';
import { cadastro as t } from '../../copy/corrida/cadastro';
import { coresDoCarro } from '../../copy/corrida/cores';
import { DRIVER_FILE_MAX_BYTES, DRIVER_FILE_TYPES, submitDriverDossier, uploadDriverFile, type DriverDossier, type DriverFileKind } from '../../services/driverDossier';
import { PrivateDriverPhoto } from '../mobilidade/RideDriverIdentity';
import { missingPhoto, PHOTOS } from './signupSteps';

const LIMITS = { types: DRIVER_FILE_TYPES, maxBytes: DRIVER_FILE_MAX_BYTES, wrongType: t.tipoErrado, tooLarge: t.grande };

/** One photo per screen, and the check before sending. Each photo is on the server as soon as it is accepted. */
export default function SignupPhotos({ dossier, onChanged, onBack, onDetails }: {
  dossier: DriverDossier;
  onChanged: () => void;
  /** "Voltar" on the first photo: the question before it. */
  onBack: () => void;
  /** To correct what was written, from the first question. */
  onDetails: () => void;
}) {
  // Where the person went by hand; otherwise the first photo that is missing, and then the check
  const [chosen, setChosen] = useState<{ kind: DriverFileKind; replace: boolean } | null>(null);
  // Accepted now, before the server is read again: the next question does not wait for it
  const [sent, setSent] = useState<DriverFileKind[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const kind = chosen?.kind ?? missingPhoto(dossier, sent);
  const file = kind && dossier.files.find(item => item.kind === kind);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(kind);
  useEffect(() => {
    if (shown.current !== kind) title.current?.focus();
    shown.current = kind;
  }, [kind]);
  const heading = (text: string) => <h2 ref={title} tabIndex={-1} className="scroll-mt-32 text-2xl font-bold text-gray-800 focus:outline-hidden">{text}</h2>;
  const reason = dossier.reason && <p className="rounded-xl bg-amber-50 p-3 text-amber-950">{t.motivo(dossier.reason)}</p>;

  if (kind) {
    const at = PHOTOS.indexOf(kind);
    const words = t.fotos[kind];
    return <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className={simpleScope}><Button variant="secondary" onClick={() => at ? setChosen({ kind: PHOTOS[at - 1], replace: false }) : onBack()}>
          <ArrowLeft size={20} aria-hidden="true" />{t.voltar}
        </Button></div>
        <p className="text-gray-600">{t.foto(at + 1, PHOTOS.length)}</p>
      </div>
      {heading(words.nome)}
      {reason}
      <p>{words.dica}</p>
      {file && !chosen?.replace ? <>
        <p role="status">{t.enviada}</p>
        <div className={simpleScope}><PrivateDriverPhoto key={file.id} file={file.id} label={words.nome} /></div>
        <Button variant="simple" onClick={() => setChosen(null)}>{t.continuar}</Button>
        <Button variant="simpleSecondary" onClick={() => setChosen({ kind, replace: true })}>{t.trocar}</Button>
      </> : <DocumentCapture key={kind} id={`motorista-${kind}`} photoOnly limits={LIMITS} facing={kind === 'driver_photo' ? 'user' : 'environment'}
        privacy={kind === 'driver_photo' || kind === 'vehicle_photo' ? words.quemVe : `${words.quemVe} ${t.imagem}`}
        onAccept={async photo => {
          await uploadDriverFile(kind, photo);
          setSent([...sent, kind]);
          setChosen(null);
          onChanged();
        }} />}
    </section>;
  }

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await submitDriverDossier(dossier.id);
      onChanged();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };
  return <section className="space-y-4">
    {heading(t.conferir)}
    {reason}
    <h3 className="text-lg font-bold">{t.dados}</h3>
    <ul>
      {[dossier.name, dossier.number, [dossier.model, dossier.color && coresDoCarro[dossier.color]].filter(Boolean).join(' · '), dossier.plate]
        .map((line, index) => <li key={index} className="break-words">{line}</li>)}
    </ul>
    <Button variant="simpleSecondary" disabled={busy} onClick={onDetails}>{t.corrigirDados}</Button>
    <h3 className="text-lg font-bold">{t.suasFotos}</h3>
    <ul className="space-y-2">
      {PHOTOS.map(item => <li key={item}>
        <Button variant="simpleSecondary" disabled={busy} onClick={() => setChosen({ kind: item, replace: true })}>{t.trocarEsta(t.fotos[item].nome)}</Button>
      </li>)}
    </ul>
    <ErrorAlert error={error} />
    <Button variant="simple" disabled={busy} onClick={() => void send()}>{t.enviar}</Button>
  </section>;
}
