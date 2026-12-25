import React, { ReactNode, Ref, Suspense, useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { LegalDocId } from '../config/legal';
import { aceite as t } from '../copy/conta/aceite';
import { lazyPiece } from '../lib/lazyPiece';
import { useAsync } from '../lib/useAsync';
import { acceptCurrentTerms, fetchConsentGaps } from '../services/account';
import ErrorAlert from './ErrorAlert';
import FieldError from './FieldError';
import Button from './ui/Button';
import LinkButton from './ui/LinkButton';
import { cardClassRoomy } from './ui/classes';
import { simpleScope } from './ui/simpleScope';

// Read over this screen, so nothing typed below is lost: loaded on the first tap
const LegalSheet = lazyPiece(() => import('./conta/LegalSheet'), <p role="alert" className="text-base text-red-700">{t.semTexto}</p>);

/** A sentence to accept: the whole row ticks the box, and its words lead nowhere (the texts open from links of their own). */
const Box: React.FC<{ label: string; checked: boolean; missing: boolean; inputRef: Ref<HTMLInputElement>; onChange: (checked: boolean) => void }> = ({
  label,
  checked,
  missing,
  inputRef,
  onChange,
}) => {
  const errorId = useId();
  return (
    <div>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 text-base text-gray-800">
        <input
          ref={inputRef}
          type="checkbox"
          className="h-6 w-6 shrink-0"
          checked={checked}
          onChange={e => onChange(e.target.checked)}
          aria-invalid={missing ? true : undefined}
          aria-describedby={missing ? errorId : undefined}
        />
        <span>{label}</span>
      </label>
      {missing && <FieldError id={errorId}>{t.missing}</FieldError>}
    </div>
  );
};

/**
 * Renders its children only after the signed-in user has accepted the current Terms of Use and
 * Privacy Policy and made the declaration of 18 years or more; otherwise asks for them and records
 * them in `consents`. It is the last step of the sign-in for whoever never accepted (`page`: the question
 * is the whole screen), and covers whoever came in another way (e.g. the link in the login e-mail),
 * a new edition of the texts, and accounts made before the declaration existed.
 */
const TermsGate: React.FC<{ userId: string; children?: ReactNode; onAccepted?: () => void; page?: boolean }> = ({ userId, children, onAccepted, page = false }) => {
  const gaps = useAsync(() => fetchConsentGaps(userId), userId);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [declaredAge, setDeclaredAge] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [legal, setLegal] = useState<LegalDocId | null>(null);
  const termsRef = useRef<HTMLInputElement>(null);
  const ageRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const asking = page && !(gaps.loading && !gaps.data) && gaps.data?.missing.length !== 0;
  // The code field left the screen: who listens to it goes on from the question that took its place
  useEffect(() => {
    if (asking) titleRef.current?.focus();
  }, [asking]);

  if (gaps.loading && !gaps.data) {
    return <p role="status" className="text-base text-gray-600">{t.checking}</p>;
  }
  if (!gaps.data) {
    // Without the answer nobody goes through on a guess, and nobody is asked again for what may be accepted already
    return (
      <div className={`${simpleScope} space-y-4`}>
        {page && <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-bold text-gray-800 outline-hidden">{t.titleOffline}</h1>}
        <ErrorAlert error={gaps.error} withAction onRetry={gaps.reload} />
      </div>
    );
  }
  const { missing, renewed } = gaps.data;
  if (missing.length === 0) return <>{children}</>;

  const needsTerms = missing.includes('terms') || missing.includes('privacy');
  const needsAge = missing.includes('age_declaration');
  const Title = page ? 'h1' : 'h2';

  const accept = async (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    // The button never goes mute: what is missing is said next to its box, and the focus goes there
    const first = needsTerms && !acceptedTerms ? termsRef : needsAge && !declaredAge ? ageRef : null;
    if (first) {
      first.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await acceptCurrentTerms(userId, { ageDeclared: declaredAge });
      gaps.reload();
      onAccepted?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  /** Closed first: after a file that did not arrive, the same tap asks for it again (lib/lazyPiece.ts). */
  const read = (id: LegalDocId) => {
    flushSync(() => setLegal(null));
    setLegal(id);
  };

  return (
    <form onSubmit={accept} noValidate className={`${simpleScope} space-y-4${page ? '' : ` ${cardClassRoomy}`}`} aria-labelledby={titleId}>
      <Title id={titleId} ref={titleRef} tabIndex={-1} className={`outline-hidden ${page ? 'text-2xl' : 'text-lg'} font-bold text-gray-800`}>
        {renewed ? t.titleRenewed : page ? t.titleSignedIn : t.title}
      </Title>
      {renewed && <p className="text-base text-gray-600">{t.renewed}</p>}
      {needsTerms && (
        <div>
          <Box label={t.terms} checked={acceptedTerms} missing={tried && !acceptedTerms} inputRef={termsRef} onChange={setAcceptedTerms} />
          <div className="flex flex-wrap gap-x-4 text-base">
            <LinkButton onClick={() => read('termos')}>{t.readTerms}</LinkButton>
            <LinkButton onClick={() => read('privacidade')}>{t.readPrivacy}</LinkButton>
          </div>
        </div>
      )}
      {needsAge && <Box label={t.age} checked={declaredAge} missing={tried && !declaredAge} inputRef={ageRef} onChange={setDeclaredAge} />}
      {/* Recorded, but what came back could not be read: the same button tries again */}
      <ErrorAlert error={error ?? gaps.error} />
      <Button type="submit" variant="simple" disabled={busy || gaps.loading}>
        {busy || gaps.loading ? t.accepting : t.accept}
      </Button>
      {legal && (
        <Suspense fallback={null}>
          <LegalSheet id={legal} onClose={() => setLegal(null)} />
        </Suspense>
      )}
    </form>
  );
};

export default TermsGate;
