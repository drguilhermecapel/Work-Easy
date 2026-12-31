import AsaasFinancialNotice from '../AsaasFinancialNotice';
import React, { type ReactNode } from 'react';
import Markdown, { type MarkdownLinkProps } from '../../lib/markdown';
import type { LegalDocId } from '../../config/legal';
import { useAsync } from '../../lib/useAsync';
import { loadLegalSource } from '../../pages/legal/sources';
import { LEGAL_PROSE } from '../../pages/legal/prose';
import BottomSheet from '../ui/BottomSheet';
import ErrorAlert from '../ErrorAlert';
import Loading from '../ui/Loading';
import { aceite as t } from '../../copy/conta/aceite';

// Inside the sheet every link opens in a new tab, so the sign-in in progress is never lost
const renderLink = ({ href, className, children }: MarkdownLinkProps): ReactNode => (
  <a href={href} className={className} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

/** The full text of the terms or the privacy policy, read without leaving the screen that asks for them (plan SC-04). */
const LegalSheet: React.FC<{ id: LegalDocId; onClose: () => void }> = ({ id, onClose }) => {
  const text = useAsync(() => loadLegalSource(id), id);
  return (
    <BottomSheet open title={id === 'termos' ? t.termsTitle : t.privacyTitle} onClose={onClose}>
      <AsaasFinancialNotice />
      <ErrorAlert error={text.error} withAction onRetry={text.reload} />
      {text.data === undefined && !text.error ? <Loading label={t.loading} /> : <Markdown source={text.data ?? ''} headingOffset={1} skipFirstH1 minHeading={3} classNames={LEGAL_PROSE} renderLink={renderLink} />}
    </BottomSheet>
  );
};

export default LegalSheet;
