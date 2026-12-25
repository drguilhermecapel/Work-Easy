import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import { formatDuration } from '../../components/cliente/format';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import FocusedStatus from '../../components/ui/FocusedStatus';
import PriceForm from '../../components/pro/PriceForm';
import { useProvider } from '../../components/pro/proContext';
import { priceText } from '../../components/pro/serviceDraft';
import Button from '../../components/ui/Button';
import { cardClassRoomy, simpleButton } from '../../components/ui/classes';
import EmptyState from '../../components/ui/EmptyState';
import { simpleScope } from '../../components/ui/simpleScope';
import { loadPublicSettings } from '../../config/features';
import { preco as t } from '../../copy/trabalho/preco';
import { useAsync } from '../../lib/useAsync';
import { deleteService, listMyServices, type ServiceRow } from '../../services/proServices';
import { getPolicies, listMyOccupations } from '../../services/providers';

const load = async (providerId: string) => {
  const [services, occupations, settings] = await Promise.all([listMyServices(providerId), listMyOccupations(providerId), loadPublicSettings()]);
  const policies = await getPolicies([...occupations, ...services].map(item => item.occupation_slug));
  return {
    services,
    // The main one first, as the database sends them
    occupations: occupations.map(item => item.occupation_slug),
    // The page of the person shows the prices of what the team already approved
    approved: occupations.filter(item => item.approved && item.registry_status !== 'rejected').map(item => item.occupation_slug),
    allowedUnits: Object.fromEntries(Object.entries(policies).map(([slug, policy]) => [slug, policy?.priceUnits])),
    instantEnabled: settings.instantBookingEnabled,
  };
};

const frame = `mx-auto max-w-xl space-y-6 ${simpleScope}`;

/** `/pro/servicos` on the simple screens: the first price straight away, then the list of the prices of the person. */
const PrecoSimples: React.FC = () => {
  const { provider } = useProvider();
  const { data, error, reload } = useAsync(() => load(provider.id), provider.id);
  // The list after what was saved or deleted in this visit: no need to read everything again
  const [changed, setChanged] = useState<ServiceRow[] | null>(null);
  // The id of the price being changed, or 'novo'
  const [open, setOpen] = useState<string | null>(null);
  // `service` is what was saved; null when a price was deleted
  const [notice, setNotice] = useState<{ id: number; service: ServiceRow | null } | null>(null);

  if (!data) return error ? <div className={frame}><ErrorAlert error={error} withAction onRetry={reload} /></div> : <PageStatus />;
  const services = changed ?? data.services;
  if (data.occupations.length === 0 && services.length === 0) {
    return <EmptyState title={t.semTrabalho} action={{ label: t.abrirCadastro, to: '/pro/cadastro' }} />;
  }

  const finish = (next: ServiceRow[], service: ServiceRow | null) => {
    setChanged(next);
    setOpen(null);
    setNotice(before => ({ id: (before?.id ?? 0) + 1, service }));
  };
  const saved = (service: ServiceRow) => {
    const known = services.some(item => item.id === service.id);
    finish(known ? services.map(item => (item.id === service.id ? service : item)) : [...services, service], service);
  };
  const remove = async (id: string) => {
    await deleteService(id);
    finish(services.filter(item => item.id !== id), null);
  };
  const show = (id: string | null) => {
    setNotice(null);
    setOpen(id);
  };
  const seen = (service: ServiceRow) => provider.status === 'approved' && data.approved.includes(service.occupation_slug);
  const form = {
    providerId: provider.id,
    occupations: data.occupations,
    allowedUnits: data.allowedUnits,
    priced: services.map(item => item.occupation_slug),
    instantEnabled: data.instantEnabled,
    onSaved: saved,
  };

  return (
    <div className={frame}>
      {notice && (
        <FocusedStatus key={notice.id}>
          <p className="font-semibold">{notice.service ? t.salvo : t.apagado}</p>
          {notice.service && <p>{!notice.service.active ? t.escondido : seen(notice.service) ? t.salvoVisivel : t.salvoDepois}</p>}
          {notice.service && <Link to="/pro" className={simpleButton}>{t.proximo}</Link>}
        </FocusedStatus>
      )}
      {services.length > 0 && (
        <ul className="space-y-3">
          {services.map(service => {
            const occupation = findOccupation(service.occupation_slug)?.name ?? service.occupation_slug;
            return (
              <li key={service.id}>
                {open === service.id ? (
                  <PriceForm {...form} service={service} onDelete={() => remove(service.id)} onCancel={() => show(null)} />
                ) : (
                  <div className={`${cardClassRoomy} space-y-3`}>
                    <div className="text-base text-gray-700">
                      <h2 className="text-lg font-bold text-gray-900 break-words">{service.title}</h2>
                      {occupation !== service.title && <p>{occupation}</p>}
                      <p className="text-xl font-bold text-gray-900">{priceText(service)}</p>
                      {service.duration_minutes !== null && <p>{t.leva(formatDuration(service.duration_minutes))}</p>}
                      {service.description && <p className="break-words">{service.description}</p>}
                      {!service.active && <p>{t.escondido}</p>}
                    </div>
                    <Button variant="simpleSecondary" aria-label={t.mudarDe(service.title)} onClick={() => show(service.id)}>{t.mudar}</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {services.length === 0 ? (
        <PriceForm {...form} />
      ) : data.occupations.length === 0 ? null : open === 'novo' ? (
        <PriceForm {...form} onCancel={() => show(null)} />
      ) : (
        <Button variant="simpleSecondary" onClick={() => show('novo')}>{t.outro}</Button>
      )}
    </div>
  );
};

export default PrecoSimples;
