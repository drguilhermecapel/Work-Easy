import AsaasFinancialNotice from '../../components/AsaasFinancialNotice';
import React, { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, MessageCircle, Printer } from 'lucide-react';
import Markdown, { type MarkdownLinkProps } from '../../lib/markdown';
import { company, legalDocById, legalInForce, type LegalDocId } from '../../config/legal';
import { sac } from '../../copy/conta/sac';
import { formatPhoneBR } from '../../lib/phone';
import { useAsync } from '../../lib/useAsync';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';
import CompanyDetails from '../../components/CompanyDetails';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { loadLegalSource } from './sources';
import { LEGAL_PROSE } from './prose';
import { panelFlat, simpleButton } from '../../components/ui/classes';
import { externalLinkProps } from '../../platform/external';
import { conciergeLink } from '../cliente/concierge';

/** In-app targets go through the router (the native shells use hash URLs); the rest are plain anchors. */
const renderLink = ({ href, external, className, children }: MarkdownLinkProps): ReactNode => {
  if (external) {
    return (
      <a href={href} className={className} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  if (href.startsWith('/')) {
    return (
      <Link to={href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
};

const DocText: React.FC<{ id: LegalDocId }> = ({ id }) => {
  const text = useAsync(() => loadLegalSource(id), id);
  if (text.data === undefined) {
    if (!text.error) return <PageStatus />;
    return (
      <div className="space-y-3">
        <ErrorAlert error={text.error} />
        <button type="button" onClick={text.reload} className="min-h-11 font-semibold text-primary underline">
          Tentar de novo
        </button>
      </div>
    );
  }
  // The page prints the h1: a "#" title at the top of the file is left out (its "##" sections stay h2),
  // and a text without one starts its sections at "#", which becomes h2 as well
  return <Markdown source={text.data} headingOffset={1} skipFirstH1 minHeading={2} classNames={LEGAL_PROSE} renderLink={renderLink} />;
};

/** Who opens the help page has a problem: the way to a person comes before the text (DD237). */
const HelpFirst: React.FC = () => {
  const { sacWhatsapp } = company();
  if (!sacWhatsapp) return null;
  return (
    <a {...externalLinkProps(conciergeLink(sacWhatsapp, sac.mensagem))} className={`${simpleButton} mb-6 gap-2 print:hidden`}>
      <MessageCircle size={20} aria-hidden="true" /> {sac.pessoa}
    </a>
  );
};

/** Where to reach customer service, from the build variables. */
const SacChannels: React.FC = () => {
  const { sacEmail, sacWhatsapp } = company();
  if (!sacEmail && !sacWhatsapp) return null;
  return (
    <section aria-labelledby="sac-canais" className={`${panelFlat} mt-8 p-5 print:border-0 print:p-0`}>
      <h2 id="sac-canais" className="text-lg font-bold text-gray-900 mb-2">
        Canais de atendimento
      </h2>
      <ul className="space-y-1 text-gray-700">
        {sacEmail && (
          <li>
            E-mail:{' '}
            <a href={`mailto:${sacEmail}`} className="inline-flex min-h-11 items-center text-primary underline print:text-black">
              {sacEmail}
            </a>
          </li>
        )}
        {sacWhatsapp && (
          <li>
            WhatsApp:{' '}
            <a href={`https://wa.me/${sacWhatsapp}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-primary underline print:text-black">
              {formatPhoneBR(sacWhatsapp)}
            </a>
          </li>
        )}
      </ul>
    </section>
  );
};

/** The native shells (hash URLs) run in web views where window.print() may do nothing: only the website offers the button. */
const canPrint = (): boolean => import.meta.env.VITE_ROUTER !== 'hash' && typeof window.print === 'function';

/** One legal text: title and version from config/legal.ts, body from content/legal/<id>.md. */
const LegalDocPage: React.FC<{ id: LegalDocId }> = ({ id }) => {
  const doc = legalDocById(id);
  const inForce = legalInForce();
  useDocumentTitle(pageTitle(doc.title));

  return (
    <article className="max-w-3xl mx-auto px-4 py-8 min-h-screen print:max-w-none print:min-h-0 print:p-0">
      <nav aria-label="Caminho" className="mb-4 text-gray-500 print:hidden">
        <Link to="/legal" className="inline-flex min-h-11 items-center gap-1 hover:text-primary">
          <ChevronLeft size={18} aria-hidden="true" /> Documentos legais
        </Link>
      </nav>

      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900">{doc.title}</h1>
          <p className="text-gray-500 mt-1">Versão {doc.version}</p>
        </div>
        {id !== 'sac' && canPrint() && (
          <button
            type="button"
            onClick={() => window.print()}
            className="print:hidden inline-flex min-h-11 items-center gap-1.5 font-medium text-gray-700 bg-white border border-gray-200 rounded-xl px-3 py-2 hover:bg-gray-50"
          >
            <Printer size={16} aria-hidden="true" /> Imprimir
          </button>
        )}
      </header>

      {id === 'sac' && <HelpFirst />}

      {!inForce && (
        <div
          role="note"
          className="bg-amber-50 border border-amber-100 text-amber-900 rounded-xl p-4 mb-6 print:border-black print:bg-transparent print:text-black"
        >
          <strong>Rascunho em revisão jurídica.</strong> Este texto ainda não foi aprovado por advogado e pode mudar antes de passar a valer.
        </div>
      )}

      <AsaasFinancialNotice />
      <DocText id={id} />

      {id === 'sac' && <SacChannels />}
      <CompanyDetails channels={id !== 'sac'} className="mt-10 pt-4 border-t border-gray-200 text-gray-600 print:text-black" />
    </article>
  );
};

export default LegalDocPage;
