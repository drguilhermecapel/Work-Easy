import React from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import RequireAdmin from '../../components/RequireAdmin';
import { analise } from '../../copy/admin/analise';
import { menuAdmin as t } from '../../copy/admin/hoje';
import { tarifas } from '../../copy/admin/tarifas';
import { uso } from '../../copy/admin/uso';
import { useAsync } from '../../lib/useAsync';
import { useRidesShown } from '../../lib/useRidesShown';
import { getReviewCounts, type ReviewCounts } from '../../services/admin';

/** What the pages of the section receive from the shell. */
export interface AdminOutlet { refreshCounts: () => void }

// Plan LO-05: "Hoje" first, then 3 groups instead of 14 flat items. The ride group stays folded unless the
// page shown is one of its own, and is away while the site has no rides (DD238); the "Hoje" screen says whether rides are on in this environment.
const GROUPS = [
  {
    id: 'servicos', label: t.grupos.servicos, links: [
      { to: '/admin/prestadores', label: 'Prestadores', end: false },
      { to: '/admin/disputas', label: 'Disputas', end: false },
      { to: '/admin/denuncias', label: 'Denúncias', end: false },
      { to: '/admin/pagamentos', label: 'Pagamentos', end: false },
      { to: '/admin/painel', label: 'Painel', end: true },
    ],
  },
  {
    id: 'corridas', label: t.grupos.corridas, folded: true, links: [
      { to: '/admin/corridas', label: 'Corridas', end: true },
      { to: '/admin/corridas/piloto', label: 'Piloto de corridas', end: false },
      { to: '/admin/corridas/contas', label: 'Contas de corridas', end: false },
      { to: '/admin/corridas/modalidades', label: 'Modalidades de corrida', end: false },
      { to: '/admin/corridas/placar', label: 'Placar de corridas', end: false },
      { to: '/admin/corridas/liberacao', label: 'Liberação do turno', end: false },
      { to: '/admin/corridas/tarifas', label: tarifas.menu, end: false },
      { to: '/admin/corridas/uso', label: uso.menu, end: false },
    ],
  },
  {
    id: 'sistema', label: t.grupos.sistema, links: [
      { to: '/admin/ligado', label: t.ligado, end: false },
      { to: '/admin/configuracoes', label: 'Configurações', end: false },
      { to: '/admin/auditoria', label: 'Auditoria', end: false },
      { to: '/admin/lgpd', label: 'LGPD', end: false },
    ],
  },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center whitespace-nowrap text-sm font-semibold px-3.5 rounded-xl border ${
    isActive ? 'bg-primary text-white border-primary' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
  }`;

/** How many registrations wait for the team, red when one is late; the words are read with the link. */
const ReviewBadge: React.FC<{ counts: ReviewCounts }> = ({ counts }) => counts.to_review === 0 ? null : (
  <span className={`ml-2 rounded-full px-2 text-xs font-bold leading-5 ${counts.late > 0 ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
    <span aria-hidden="true">{counts.to_review}</span>
    <span className="sr-only">: {analise.menu(counts.to_review, counts.late)}</span>
  </span>
);

const Links: React.FC<{ links: (typeof GROUPS)[number]['links']; labelledBy: string; counts?: ReviewCounts }> = ({ links, labelledBy, counts }) => (
  <ul aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
    {links.map(link => (
      <li key={link.to}>
        <NavLink to={link.to} end={link.end} className={linkClass}>{link.label}{link.to === '/admin/prestadores' && counts && <ReviewBadge counts={counts} />}</NavLink>
      </li>
    ))}
  </ul>
);

const AdminMenu: React.FC<{ counts?: ReviewCounts }> = ({ counts }) => {
  const { pathname } = useLocation();
  const { shown: ridesShown } = useRidesShown();
  return (
    <nav aria-label={t.nome} className="space-y-3">
      <NavLink to="/admin" end className={linkClass}>{t.hoje}</NavLink>
        {GROUPS.map(group => {
          const labelId = `admin-grupo-${group.id}`;
          if (group.folded) {
            const inside = group.links.some(link => pathname.startsWith(link.to));
            if (!ridesShown && !inside) return null;
            return (
              <details key={group.id} open={inside} className="group">
                <summary id={labelId} className="inline-flex min-h-11 cursor-pointer items-center text-sm font-bold text-gray-700">{group.label}</summary>
                <div className="pt-2"><Links links={group.links} labelledBy={labelId} /></div>
              </details>
            );
          }
          return (
            <div key={group.id} className="space-y-1.5">
              <p id={labelId} className="text-xs font-bold uppercase tracking-wide text-gray-500">{group.label}</p>
              <Links links={group.links} labelledBy={labelId} counts={counts} />
            </div>
          );
        })}
    </nav>
  );
};

/** The counter is read on every page of the section and after a decision; a failed read only hides it. */
const AdminShell: React.FC = () => {
  const counts = useAsync(getReviewCounts, `admin-review-counts:${useLocation().pathname}`);
  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <AdminMenu counts={counts.data} />
      <Outlet context={{ refreshCounts: counts.reload } satisfies AdminOutlet} />
    </div>
  );
};

/** Shell of /admin: the guard, the grouped menu and the page of the section. */
const AdminLayout: React.FC = () => <RequireAdmin><AdminShell /></RequireAdmin>;

export default AdminLayout;
