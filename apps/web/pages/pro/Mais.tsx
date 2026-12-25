import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import ProPage from '../../components/pro/ProPage';
import { cardRowLink } from '../../components/ui/classes';
import { features } from '../../config/features';
import { useAuth } from '../../contexts/AuthContext';
import { maisTrabalho as t } from '../../copy/trabalho/mais';
import { setRoleMode } from '../../lib/roleMode';
import { useAsync } from '../../lib/useAsync';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { externalLinkProps } from '../../platform/external';
import { teamDashboard } from '../../services/teamShifts';
import { conciergeLink } from '../cliente/concierge';

// Plan QT-08: the four tabs hold the day to day; everything else of the work area is here, one tap away. What is used
// every week comes first.

interface Row {
  label: string;
  to: string;
  external?: boolean;
  onClick?: () => void;
}

const Rows: React.FC<{ id: string; title: string; rows: Row[] }> = ({ id, title, rows }) => (
  <section aria-labelledby={id} className="space-y-2">
    <h2 id={id} className="text-lg font-bold text-gray-800">{title}</h2>
    <ul className="space-y-2">
      {rows.map(({ label, to, external, onClick }) => {
        const body = (
          <>
            <span className="flex-1 text-base font-semibold text-gray-800">{label}</span>
            <ChevronRight size={20} className="text-gray-500" aria-hidden="true" />
          </>
        );
        const look = `${cardRowLink} min-h-14`;
        return (
          <li key={label}>
            {external ? <a {...externalLinkProps(to)} className={look}>{body}</a> : <Link to={to} onClick={onClick} className={look}>{body}</Link>}
          </li>
        );
      })}
    </ul>
  </section>
);

const Content: React.FC = () => {
  const auth = useAuth();
  // Whoever is in a team; a read that fails only leaves the line out
  const team = useAsync(async () => {
    const { teams, shifts } = await teamDashboard();
    return teams.length + shifts.length > 0;
  }, 'pro-mais-equipe').data;
  const rides = useRideNetwork();
  const phone = features.conciergeWhatsApp;
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Rows
        id="mais-trabalho"
        title={t.trabalho}
        rows={[
          { label: t.preco, to: '/pro/servicos' },
          { label: t.clientes, to: '/pro/clientes' },
          { label: t.cobrancas, to: '/pro/cobrancas' },
          { label: t.orcamentos, to: '/pro/orcamentos' },
          ...(team ? [{ label: t.plantoes, to: '/plantoes' }] : []),
          // careAccess is already false in the store builds, which have no care line
          ...(auth.careAccess ? [{ label: t.cuidado, to: '/pro/plantoes' }] : []),
        ]}
      />
      <Rows
        id="mais-outras"
        title={t.outras}
        rows={[
          { label: t.cadastro, to: '/pro/cadastro' },
          { label: t.conta, to: '/conta' },
          // While no ride is taken this door only says "not yet"; it comes by itself when they open
          ...(rides.open ? [{ label: t.dirigir, to: '/motorista' }] : []),
          { label: t.preciso, to: '/', onClick: () => setRoleMode('cliente') },
          phone ? { label: t.ajuda, to: conciergeLink(phone, t.ajudaMensagem), external: true } : { label: t.ajuda, to: '/sac' },
        ]}
      />
    </div>
  );
};

const Mais: React.FC = () => (
  <ProPage title={t.titulo} banner={false}>
    <Content />
  </ProPage>
);

export default Mais;
