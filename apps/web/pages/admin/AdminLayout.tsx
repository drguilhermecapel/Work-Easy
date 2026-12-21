import React from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import RequireAdmin from '../../components/RequireAdmin';
import { menuAdmin as t } from '../../copy/admin/hoje';

// Plan LO-05: "Hoje" first, then 3 groups instead of 14 flat items. The ride group stays folded unless the
// page shown is one of its own; the "Hoje" screen says whether rides are on in this environment.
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
    ],
  },
  {
    id: 'sistema', label: t.grupos.sistema, links: [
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

const Links: React.FC<{ links: (typeof GROUPS)[number]['links']; labelledBy: string }> = ({ links, labelledBy }) => (
  <ul aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
    {links.map(link => (
      <li key={link.to}>
        <NavLink to={link.to} end={link.end} className={linkClass}>{link.label}</NavLink>
      </li>
    ))}
  </ul>
);

/** Shell of /admin: the guard, the grouped menu and the page of the section. */
const AdminLayout: React.FC = () => {
  const { pathname } = useLocation();
  return (
    <RequireAdmin>
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        <nav aria-label={t.nome} className="space-y-3">
          <NavLink to="/admin" end className={linkClass}>{t.hoje}</NavLink>
          {GROUPS.map(group => {
            const labelId = `admin-grupo-${group.id}`;
            if (group.folded) {
              const inside = group.links.some(link => pathname.startsWith(link.to));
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
                <Links links={group.links} labelledBy={labelId} />
              </div>
            );
          })}
        </nav>
        <Outlet />
      </div>
    </RequireAdmin>
  );
};

export default AdminLayout;
