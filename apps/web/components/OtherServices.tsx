import React from 'react';
import { findOccupation } from '../catalog';
import { profissionais as t } from '../copy/cliente/profissionais';

/** What else a professional does, as tags (DD252). With `max`, the rest is only counted: "+2 serviços". */
const OtherServices: React.FC<{ services: ReadonlyArray<{ slug: string; name?: string }>; max?: number }> = ({ services, max = services.length }) => {
  if (services.length === 0) return null;
  const tag = 'rounded-full bg-gray-100 px-3 py-1 text-base text-gray-800';
  return (
    <ul aria-label={t.tambem} className="flex flex-wrap gap-2">
      {services.slice(0, max).map(item => (
        <li key={item.slug} className={tag}>{findOccupation(item.slug)?.name ?? item.name ?? item.slug}</li>
      ))}
      {services.length > max && <li className={`${tag} font-semibold`}>{t.maisServicos(services.length - max)}</li>}
    </ul>
  );
};

export default OtherServices;
