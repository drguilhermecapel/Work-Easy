import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Printer, XCircle } from 'lucide-react';
import { AppError, toAppError } from '../../lib/errors';
import { backendEnabled } from '../../lib/supabase';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { getQuoteByToken, lineTotalCents, respondQuote, type PublicQuote } from '../../services/publicQuotes';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import LinkButton from '../../components/ui/LinkButton';
import { cardClassRoomy } from '../../components/ui/classes';
import { simpleScope } from '../../components/ui/simpleScope';
import { orcamento as t } from '../../copy/cliente/orcamento';

// Hides the app chrome when the quote is printed or saved as PDF
const PRINT_CSS = `@media print {
  nav, footer, [role="note"].bg-amber-100 { display: none !important; }
  body, .bg-gray-50 { background: #fff !important; }
}`;

const STATUS_STYLE: Record<keyof typeof t.situacao, string> = {
  accepted: 'bg-green-50 border-green-100 text-green-800',
  declined: 'bg-gray-50 border-gray-200 text-gray-700',
  expired: 'bg-amber-50 border-amber-100 text-amber-800',
};

/** Errors of respond_quote that read better with quote wording than with the shared table. */
const responseError = (err: unknown): unknown => {
  const error = toAppError(err);
  if (error.code === 'invalid_transition') return new AppError('invalid_transition', { cause: err, message: t.jaRespondido });
  if (error.code === 'not_allowed') return new AppError('not_found', { cause: err, message: t.linkErrado });
  return error;
};

/** One question for whoever got the link: what is in it, how much it is, and "Aceitar" or "Recusar" (DD237). */
const QuoteView: React.FC<{ quote: PublicQuote; token: string; onChanged: () => void }> = ({ quote, token, onChanged }) => {
  const [asking, setAsking] = useState<'accept' | 'decline' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const answeredRef = useRef<HTMLParagraphElement>(null);
  const answeredHere = useRef(false);

  const respond = async (accept: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await respondQuote(token, accept, quote.total_cents);
      answeredHere.current = true;
    } catch (err) {
      setError(responseError(err));
    } finally {
      setAsking(null);
      setBusy(false);
      onChanged(); // also after a failure: the quote may have expired or been answered meanwhile
    }
  };

  const open = quote.status === 'sent';
  // The two buttons leave with the answer: the focus goes to the sentence that takes their place
  useEffect(() => {
    if (!open && answeredHere.current) answeredRef.current?.focus();
  }, [open]);
  const answered = quote.status in STATUS_STYLE ? (quote.status as keyof typeof STATUS_STYLE) : null;
  const total = formatCents(quote.total_cents);

  return (
    <article className={`${cardClassRoomy} sm:p-8 space-y-5 text-base text-gray-700`} aria-labelledby="orcamento-titulo">
      <header className="space-y-1">
        <p>
          {t.de}{' '}
          {quote.provider.page_public ? (
            <Link to={`/p/${encodeURIComponent(quote.provider.slug)}`} className="inline-flex min-h-11 items-center font-semibold text-primary underline break-words">
              {quote.provider.display_name}
            </Link>
          ) : (
            <span className="font-semibold break-words">{quote.provider.display_name}</span>
          )}
        </p>
        <h1 id="orcamento-titulo" className="text-2xl font-bold text-gray-800 break-words">{quote.title}</h1>
        {quote.client_name && <p className="break-words">{t.para(quote.client_name)}</p>}
        <p className="text-gray-600">
          {t.emitido(formatDateBR(quote.created_at))}
          {quote.valid_until && <> · {t.valido(formatDateBR(quote.valid_until))}</>}
        </p>
      </header>

      <section aria-labelledby="orcamento-itens" className="space-y-2">
        <h2 id="orcamento-itens" className="font-semibold text-gray-800">{t.itens}</h2>
        {quote.items.length === 0 ? (
          <p>{t.semItens}</p>
        ) : (
          <ul className="divide-y divide-gray-100 border-y border-gray-100">
            {quote.items.map((item, index) => (
              <li key={index} className="flex justify-between gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-gray-900 break-words">{item.description}</p>
                  {item.quantity !== 1 && <p className="text-gray-600">{t.item(item.quantity.toLocaleString('pt-BR'), formatCents(item.unit_price_cents))}</p>}
                </div>
                <p className="font-semibold text-gray-900">{formatCents(lineTotalCents(item))}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="flex items-baseline justify-between gap-4 text-gray-900">
          <span className="font-bold">{t.total}</span>
          <span className="text-2xl font-bold">{total}</span>
        </p>
      </section>

      {quote.notes && (
        <section aria-labelledby="orcamento-obs">
          <h2 id="orcamento-obs" className="font-semibold text-gray-800">{t.observacoes}</h2>
          <p className="whitespace-pre-line break-words">{quote.notes}</p>
        </section>
      )}

      {answered && (
        <p ref={answeredRef} tabIndex={-1} role="status" className={`flex items-start gap-2 rounded-xl border p-3 ${STATUS_STYLE[answered]}`}>
          {answered === 'accepted' ? <CheckCircle2 size={20} className="mt-0.5 shrink-0" aria-hidden="true" /> : <XCircle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />}
          <span>{t.situacao[answered]}</span>
        </p>
      )}

      <ErrorAlert error={error} className="print:hidden" />

      <div className="space-y-3 print:hidden">
        {open && (
          <>
            <Button variant="simple" onClick={() => setAsking('accept')}>{t.aceitar}</Button>
            <Button variant="simpleSecondary" onClick={() => setAsking('decline')}>{t.recusar}</Button>
            <p>{t.semPagar}</p>
          </>
        )}
        <LinkButton onClick={() => window.print()} className="inline-flex items-center gap-2">
          <Printer size={20} aria-hidden="true" /> {t.imprimir}
        </LinkButton>
      </div>

      <ConfirmDialog
        open={open && asking !== null}
        title={asking === 'decline' ? t.recusarPergunta : t.aceitarPergunta(total)}
        confirmLabel={asking === 'decline' ? t.simRecusar : t.simAceitar}
        cancelLabel={t.voltar}
        danger={asking === 'decline'}
        busy={busy}
        onConfirm={() => void respond(asking === 'accept')}
        onCancel={() => setAsking(null)}
      >
        {t.consequencia}
      </ConfirmDialog>
    </article>
  );
};

const Orcamento: React.FC = () => {
  const { token = '' } = useParams();
  const quote = useAsync(() => (backendEnabled ? getQuoteByToken(token) : Promise.resolve(null)), `${backendEnabled}:${token}`);

  // The link is private: keep it out of search engines
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  if (!backendEnabled) {
    return (
      <BackendNotice title={t.demoTitulo}>
        <p>{t.demoTexto}</p>
      </BackendNotice>
    );
  }
  if (quote.loading && !quote.data && !quote.error) return <PageStatus />;
  if (quote.error && !quote.data) {
    return (
      <div className={`${simpleScope} mx-auto max-w-xl px-4 py-6`}>
        <ErrorAlert error={quote.error} withAction onRetry={quote.reload} />
      </div>
    );
  }
  if (!quote.data) {
    return (
      <BackendNotice title={t.naoEncontrado}>
        <p>{t.naoEncontradoAjuda}</p>
      </BackendNotice>
    );
  }
  return (
    <div className={`${simpleScope} mx-auto max-w-xl px-4 py-6`}>
      <style>{PRINT_CSS}</style>
      <QuoteView quote={quote.data} token={token} onChanged={quote.reload} />
    </div>
  );
};

export default Orcamento;
