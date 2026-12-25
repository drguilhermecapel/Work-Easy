import React from 'react';
import { documentos as t } from '../../../copy/trabalho/documentos';
import type { VerificationPlan } from '../../../services/verificationPlan';
import BackgroundCheckGuide from '../BackgroundCheckGuide';
import DocumentCapture from '../DocumentCapture';
import type { DocumentTarget } from '../documentQueue';
import { documentWords } from './documentWords';

/**
 * One file to send: why the last one came back, what has to show, and the camera or the list of files. The certificate
 * of criminal record has its own path. Needs a `key` per file, so that a photo never stays from one to the next.
 */
const DocumentStep: React.FC<{
  item: DocumentTarget;
  plan: VerificationPlan;
  userId: string;
  /** The consent of the certificate is recorded and in force. */
  consented: boolean;
  onAccept: (file: File) => Promise<void>;
}> = ({ item, plan, userId, consented, onAccept }) => {
  const note = 'rounded-xl bg-amber-50 p-4 text-base text-amber-900';
  return (
    <>
      {item.withdrawn && <p className={note}>{t.antecedentes.retirada}</p>}
      {item.rejected && !item.withdrawn && <p className={note}>{item.reason ? t.recusado(item.reason) : t.recusadoSemMotivo}</p>}
      {item.step === 'antecedentes' ? (
        <BackgroundCheckGuide userId={userId} consented={consented} onAccept={onAccept} />
      ) : (
        <>
          <p className="text-base text-gray-700">{documentWords(plan, item).hint}</p>
          <DocumentCapture
            id={item.id}
            facing={item.part === 'selfie' ? 'user' : 'environment'}
            photoOnly={item.part === 'selfie'}
            onAccept={onAccept}
          />
        </>
      )}
    </>
  );
};

export default DocumentStep;
