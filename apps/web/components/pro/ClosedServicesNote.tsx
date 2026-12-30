import React from 'react';
import { findOccupation } from '../../catalog';
import { openServices } from '../../config/launchCell';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';

/** Which of the chosen services do not take requests yet (featured_occupations): nobody waits for what cannot come. */
const ClosedServicesNote: React.FC<{ services: readonly string[]; featured: readonly string[] }> = ({ services, featured }) => {
  const open = openServices(featured);
  const closed = open ? services.filter(slug => !open.includes(slug)) : [];
  if (closed.length === 0) return null;
  return (
    <p className="rounded-xl bg-amber-50 p-4 text-base text-amber-900">
      {t.outrosFechados(closed.map(slug => findOccupation(slug)?.name ?? slug).join(', '))}
    </p>
  );
};

export default ClosedServicesNote;
