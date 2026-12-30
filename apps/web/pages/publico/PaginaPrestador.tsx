import React, { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarClock, CalendarPlus, Flag, MapPin } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { backendEnabled } from '../../lib/supabase';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { getProviderPage, type PageAvailability, type ProviderPage } from '../../services/discovery';
import Avatar from '../../components/Avatar';
import ReportButton from '../../components/ReportButton';
import BlockButton from '../../components/BlockButton';
import { blockProvider } from '../../services/safety';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import OtherServices from '../../components/OtherServices';
import PageStatus from '../../components/PageStatus';
import RegistryNote from '../../components/cliente/RegistryNote';
import { Stars } from '../../components/cliente/Stars';
import { WEEKDAYS, formatDuration, formatPriceRange, shortTime } from '../../components/cliente/format';
import FoldRow from '../../components/ui/FoldRow';
import { cardClassCompact, cardClassRoomy, cardSurface, simpleButton } from '../../components/ui/classes';
import { simpleScope } from '../../components/ui/simpleScope';
import { paginaProfissional as t } from '../../copy/cliente/paginaProfissional';

/** "Segunda-feira: 08:00 às 12:00, 14:00 às 18:00", in weekday order. */
const scheduleByDay = (availability: PageAvailability[]): Array<{ weekday: number; slots: string[] }> => {
  const days = new Map<number, string[]>();
  for (const a of availability) {
    days.set(a.weekday, [...(days.get(a.weekday) ?? []), `${shortTime(a.start_time)} às ${shortTime(a.end_time)}`]);
  }
  return [...days.entries()].sort(([a], [b]) => a - b).map(([weekday, slots]) => ({ weekday, slots }));
};

const average = (ratings: number[]): number => ratings.reduce((sum, r) => sum + r, 0) / ratings.length;

const foldBody = 'space-y-3 border-t border-gray-100 p-4';

/**
 * Who the person is, how much it costs and one button (DD237); what only some people look for (week,
 * reporting) opens in place at the end.
 */
const Page: React.FC<{ page: ProviderPage }> = ({ page }) => {
  const { provider, occupations, services, availability, reviews } = page;
  const primary = occupations.find(o => o.is_primary) ?? occupations[0];
  const others = occupations.filter(o => o.slug !== primary?.slug);
  const canBook = services.length > 0 && availability.length > 0;
  const schedule = scheduleByDay(availability);
  const publicRatings = occupations.some(o => o.rating_ranking);
  const rating = publicRatings && reviews.length > 0 ? average(reviews.map(r => r.rating)) : null;

  useEffect(() => {
    const previous = document.title;
    document.title = `${provider.display_name} | WorkEasy`;
    return () => {
      document.title = previous;
    };
  }, [provider.display_name]);

  return (
    <div className={`${simpleScope} mx-auto max-w-xl space-y-6 px-4 py-6 text-base text-gray-700`}>
      <header className="space-y-4">
        <div className="flex items-start gap-4">
          <Avatar name={provider.display_name} className="h-16 w-16 shrink-0 text-xl" />
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="text-2xl font-bold text-gray-800 break-words">{provider.display_name}</h1>
            {primary && (
              <div>
                {primary.is_primary && <p className="text-gray-600">{t.principal}</p>}
                <p className="text-lg font-semibold text-gray-800">{findOccupation(primary.slug)?.name ?? primary.name}</p>
                <RegistryNote status={primary.registry_status} registryName={primary.registry_name} number={primary.registry_number} uf={primary.registry_uf} />
              </div>
            )}
            {provider.base_neighborhood && (
              <p className="flex items-center gap-2">
                <MapPin size={20} className="shrink-0 text-gray-500" aria-hidden="true" /> {t.bairro(provider.base_neighborhood.name)}
              </p>
            )}
            {rating !== null && (
              <p className="flex flex-wrap items-center gap-2">
                <Stars value={rating} />
                {t.nota(rating.toFixed(1).replace('.', ','), reviews.length)}
              </p>
            )}
          </div>
        </div>
        {others.length > 0 && (
          <div className="space-y-2">
            <p className="text-gray-600" aria-hidden="true">{t.tambem}</p>
            <OtherServices services={others} />
            {others.filter(o => o.registry_status !== 'not_required').map(o => (
              <div key={o.slug}>
                <p className="font-semibold text-gray-800">{findOccupation(o.slug)?.name ?? o.name}</p>
                <RegistryNote status={o.registry_status} registryName={o.registry_name} number={o.registry_number} uf={o.registry_uf} />
              </div>
            ))}
          </div>
        )}
        {occupations.some(o => o.registry_status !== 'not_required') && <p className="text-gray-600">{t.registroAjuda}</p>}
        {provider.bio && <p className="whitespace-pre-line break-words">{provider.bio}</p>}
        {canBook ? (
          <div className="space-y-1 text-center">
            <Link to={`/agendar/${encodeURIComponent(provider.slug)}`} className={`${simpleButton} no-underline`}>
              <CalendarPlus size={20} aria-hidden="true" /> {t.agendar}
            </Link>
            {primary && (
              <Link to={`/pedido?servico=${encodeURIComponent(primary.slug)}`} className="inline-flex min-h-11 items-center text-primary underline">
                {t.outros}
              </Link>
            )}
          </div>
        ) : (
          primary && (
            <div className="space-y-2">
              <Link to={`/pedido?servico=${encodeURIComponent(primary.slug)}`} className={`${simpleButton} no-underline`}>
                {t.pedir}
              </Link>
              <p>{t.pedirAjuda}</p>
            </div>
          )
        )}
      </header>

      <section aria-labelledby="prestador-servicos" className="space-y-3">
        <h2 id="prestador-servicos" className="text-lg font-bold text-gray-800">{t.servicos}</h2>
        {services.length === 0 ? (
          <p>{t.semServicos}</p>
        ) : (
          <ul className="space-y-3">
            {services.map(service => (
              <li key={service.id} className={cardClassCompact}>
                <p className="font-semibold text-gray-900 break-words">{service.title}</p>
                <p className="font-semibold text-gray-900">{formatPriceRange(service.price_min_cents, service.price_max_cents, service.unit)}</p>
                {service.duration_minutes && <p className="text-gray-600">{t.duracao(formatDuration(service.duration_minutes))}</p>}
                {service.description && <p className="mt-1 whitespace-pre-line break-words">{service.description}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="prestador-avaliacoes" className="space-y-3">
        <h2 id="prestador-avaliacoes" className="text-lg font-bold text-gray-800">{t.avaliacoes}</h2>
        {!publicRatings ? (
          <p>{t.semNotaPublica}</p>
        ) : reviews.length === 0 ? (
          <p>{t.semAvaliacoes}</p>
        ) : (
          <ul className={`${cardClassRoomy} divide-y divide-gray-100`}>
            {reviews.map((review, index) => (
              <li key={`${review.created_at}-${index}`} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <p className="flex flex-wrap items-center gap-2 text-gray-600">
                  <Stars value={review.rating} />
                  {findOccupation(review.occupation_slug)?.name ?? review.occupation_slug} · {formatDateBR(review.created_at)}
                </p>
                {review.comment && (
                  <>
                    <p className="whitespace-pre-line break-words">{review.comment}</p>
                    <ReportButton target={{ type: 'review', providerId: provider.id, createdAt: review.created_at }} label={t.denunciarAvaliacao} />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className={`${cardSurface} divide-y divide-gray-100`}>
        {schedule.length > 0 && (
          <FoldRow title={t.horarios} icon={<CalendarClock size={20} aria-hidden="true" className="shrink-0 text-gray-500" />}>
            <div className={foldBody}>
              <dl className="space-y-2">
                {schedule.map(day => (
                  <div key={day.weekday}>
                    <dt className="text-gray-600">{WEEKDAYS[day.weekday]}</dt>
                    <dd className="text-gray-800">{day.slots.join(', ')}</dd>
                  </div>
                ))}
              </dl>
              {canBook && <p>{t.horariosAjuda}</p>}
            </div>
          </FoldRow>
        )}
        <FoldRow title={t.denuncia} icon={<Flag size={20} aria-hidden="true" className="shrink-0 text-gray-500" />}>
          <div className={foldBody}>
            <ReportButton target={{ type: 'provider', providerId: provider.id }} label={t.denunciarPerfil} />
            <BlockButton onBlock={() => blockProvider(provider.id)} label={t.bloquear} consequence={t.bloquearConsequencia(provider.display_name)} />
          </div>
        </FoldRow>
      </div>
    </div>
  );
};

const PaginaPrestador: React.FC = () => {
  const { slug = '' } = useParams();
  const result = useAsync(() => (backendEnabled ? getProviderPage(slug) : Promise.resolve(null)), `${backendEnabled}:${slug}`);

  if (!backendEnabled) {
    return (
      <BackendNotice title={t.demoTitulo}>
        <p>{t.demoTexto}</p>
      </BackendNotice>
    );
  }
  if (result.loading && !result.data && !result.error) return <PageStatus />;
  if (result.error) {
    return (
      <div className={`${simpleScope} mx-auto max-w-xl px-4 py-6`}>
        <ErrorAlert error={result.error} withAction onRetry={result.reload} />
      </div>
    );
  }
  if (!result.data) {
    return (
      <BackendNotice title={t.naoEncontrado}>
        <p>{t.naoEncontradoAjuda}</p>
      </BackendNotice>
    );
  }
  return <Page page={result.data} />;
};

export default PaginaPrestador;
