import React, { useState } from 'react';
import { ShieldAlert, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateBR } from '../../lib/timezone';
import { summarizeWeek, type WeekSummary as WeekSummaryData } from '../../services/aiAssist';
import type { Household } from '../../services/care';
import AiConsent from '../AiConsent';
import ErrorAlert from '../ErrorAlert';
import { card, primaryButton } from './styles';

/** What the family is told before anything is sent. */
export const WEEK_SUMMARY_NOTICE =
  'Ao pedir o resumo, os relatórios dos últimos 7 dias da casa escolhida são enviados a um serviço de inteligência artificial de terceiros. Os nomes cadastrados da pessoa cuidada e do cuidador são trocados por termos neutros e relatórios com palavras de saúde são retidos, mas essa troca e essa triagem podem falhar: apelidos e dados pessoais escritos no texto podem seguir junto. O resumo não é guardado, pode conter erros e não é avaliação de saúde: leia os relatórios abaixo. Para qualquer preocupação com a saúde, ligue 192 (SAMU) ou procure um médico.';

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** Why there is no summary, in the family's words. */
const nothingToSummarize = (data: WeekSummaryData): string => {
  if (data.shifts === 0) return 'Não houve plantões iniciados nos últimos 7 dias, então não há o que resumir.';
  if (data.reports_omitted > 0) return 'Os relatórios desta semana citam saúde e não foram enviados à IA. Leia-os abaixo.';
  return 'Nenhum relatório foi enviado nos últimos 7 dias, então não há o que resumir.';
};

type ReportSources = NonNullable<WeekSummaryData['source_reports']>;

const SourceLinks: React.FC<{ refs?: number[]; sources: ReportSources }> = ({ refs, sources }) => (
  <>
    {refs?.map(ref => {
      const source = sources[ref - 1];
      return (
        <Link
          key={ref}
          className="ml-1 inline-flex min-h-6 min-w-6 items-center justify-center text-xs text-primary underline"
          to={`/cuidado/plantoes/${source.shift_id}`}
          aria-label={`Fonte ${ref}, relatório de ${formatDateBR(source.date)}`}
        >
          [{ref}]
        </Link>
      );
    })}
  </>
);

const Section: React.FC<{ title: string; items: string[]; refs?: number[][]; sources: ReportSources }> = ({ title, items, refs, sources }) =>
  items.length === 0 ? null : (
    <div>
      <h4 className="font-semibold text-gray-800">{title}</h4>
      <ul className="list-disc pl-5 text-gray-700 space-y-1">
        {items.map((item, index) => (
          <li key={`${index}-${item}`} className="break-words">
            {item}
            <SourceLinks refs={refs?.[index]} sources={sources} />
          </li>
        ))}
      </ul>
    </div>
  );

const Result: React.FC<{ data: WeekSummaryData }> = ({ data }) => {
  const sources = data.source_reports ?? [];
  const notes = [
    data.reports_missing > 0 ? `${plural(data.reports_missing, 'plantão sem relatório enviado', 'plantões sem relatório enviado')}` : null,
    data.reports_omitted > 0
      ? `${plural(data.reports_omitted, 'relatório não enviado à IA', 'relatórios não enviados à IA')} porque ${data.reports_omitted === 1 ? 'cita' : 'citam'} saúde`
      : null,
    data.reports_truncated > 0 ? `${plural(data.reports_truncated, 'plantão ficou', 'plantões ficaram')} de fora por excesso de texto` : null,
  ].filter(Boolean);
  return (
    <div className="space-y-3 text-sm" aria-live="polite">
      <h3 className="font-bold text-gray-900">
        Resumo de {formatDateBR(data.period.from)} a {formatDateBR(data.period.to)}
      </h3>
      {data.summary ? (
        <>
          <p className="text-gray-700 break-words">
            {data.summary.overview}
            <SourceLinks refs={data.summary.references?.overview} sources={sources} />
          </p>
          <Section title="Atividades" items={data.summary.activities} refs={data.summary.references?.activities} sources={sources} />
          <Section title="Rotina" items={data.summary.routine} refs={data.summary.references?.routine} sources={sources} />
          <Section title="O que combinar ou perguntar ao cuidador" items={data.summary.follow_up} refs={data.summary.references?.follow_up} sources={sources} />
          <p className="text-xs text-gray-500">
            Feito a partir de {plural(data.reports_used, 'relatório', 'relatórios')} de {plural(data.shifts, 'plantão', 'plantões')}.
            {notes.length > 0 && ` ${notes.join('; ')}.`}
          </p>
          {data.source_reports && data.source_reports.length > 0 && (
            <div>
              <h4 className="font-semibold text-gray-800">Relatórios usados</h4>
              <ul className="list-disc pl-5">
                {data.source_reports.map(source => (
                  <li key={source.shift_id}>
                    <Link className="text-primary underline" to={`/cuidado/plantoes/${source.shift_id}`}>
                      Relatório de {formatDateBR(source.date)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <p className="text-gray-700">{nothingToSummarize(data)}</p>
      )}
      {data.health_notice && (
        <p role="note" className="flex items-start gap-2 text-gray-700 bg-amber-50 border border-amber-100 rounded-xl p-3">
          <ShieldAlert size={16} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{data.health_notice}</span>
        </p>
      )}
      <p className="text-xs text-gray-500">{data.notice}</p>
    </div>
  );
};

/**
 * "Resumo da semana" on the family's reports screen: asks the server for a non-clinical summary of
 * the last 7 days of one house. The summary is shown, never stored.
 */
const WeekSummary: React.FC<{ households: Household[] }> = ({ households }) => {
  const [state, setState] = useState<{
    pending: { householdId: string } | null;
    result: { householdId: string; data: WeekSummaryData } | null;
    error: unknown;
  }>({ pending: null, result: null, error: null });
  const { pending, result, error } = state;
  const shown = result && households.find(household => household.id === result.householdId);
  const pendingHousehold = pending && households.find(household => household.id === pending.householdId);
  if ((pending && !pendingHousehold) || (result && !shown)) {
    // Discard revoked data before rendering, including the identity of an unsettled request.
    setState({ pending: pendingHousehold ? pending : null, result: shown ? result : null, error });
  }

  if (households.length === 0) return null;
  const several = households.length > 1;

  const ask = async (household: Household) => {
    if (pending) return;
    const request = { householdId: household.id };
    setState(current => ({ ...current, pending: request, error: null }));
    try {
      const data = await summarizeWeek(request.householdId);
      setState(current => current.pending === request
        ? { pending: null, result: { householdId: request.householdId, data }, error: null }
        : current);
    } catch (err) {
      setState(current => current.pending === request ? { pending: null, result: null, error: err } : current);
    }
  };

  return (
    <section aria-labelledby="resumo-semana" className={`${card} space-y-3`}>
      <h2 id="resumo-semana" className="text-lg font-bold text-gray-800 flex items-center gap-2">
        <Sparkles size={18} className="text-primary shrink-0" aria-hidden="true" /> Resumo da semana com IA
      </h2>
      <p role="note" className="text-sm text-gray-700">
        {WEEK_SUMMARY_NOTICE}
      </p>
      <AiConsent>
      <div className="flex flex-wrap gap-3">
        {households.map(household => (
          <button
            key={household.id}
            type="button"
            className={primaryButton}
            disabled={pending !== null}
            onClick={() => void ask(household)}
          >
            {pending?.householdId === household.id ? 'Gerando…' : several ? `Resumo da semana · ${household.name}` : 'Resumo da semana'}
          </button>
        ))}
      </div>
      </AiConsent>
      <ErrorAlert error={error} />
      {result && shown && (
        <div className="space-y-1">
          {several && <p className="text-xs text-gray-500">Casa: {shown.name}</p>}
          <Result data={result.data} />
        </div>
      )}
    </section>
  );
};

export default WeekSummary;
