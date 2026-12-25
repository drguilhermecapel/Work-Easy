import React from 'react';
import { NavLink } from 'react-router-dom';
import { useJourney } from '../../lib/useJourney';
import { WORK_NAV } from '../navItems';

const LINKS: Array<{ to: string; label: string }> = [
  { to: '/pro', label: 'Painel' },
  { to: '/pro/cadastro', label: 'Cadastro' },
  { to: '/pro/servicos', label: 'Serviços' },
  { to: '/pro/agenda', label: 'Agenda' },
  { to: '/plantoes', label: 'Plantões' },
  { to: '/pro/pedidos', label: 'Pedidos' },
  { to: '/pro/orcamentos', label: 'Orçamentos' },
  { to: '/pro/clientes', label: 'Clientes' },
  { to: '/pro/cobrancas', label: 'Cobranças' },
  { to: '/pro/recebimentos', label: 'Recebimentos' },
];

/**
 * Tabs between the Pro screens; scrolls sideways on a phone instead of wrapping. In the new work journey (plan QT-08)
 * there are four, only on a wide screen: on a phone the same four are the bar at the bottom.
 */
const ProNav: React.FC = () => {
  const { isNew } = useJourney('trabalho');
  const links = isNew ? WORK_NAV : LINKS;
  return (
    <nav aria-label="Ferramentas do profissional" className={isNew ? 'max-md:hidden xl:hidden' : '-mx-4 px-4 overflow-x-auto no-scrollbar'}>
      <ul className="flex gap-1 w-max">
        {links.map(link => (
          <li key={link.to}>
            <NavLink
              to={link.to}
              end={link.to === '/pro'}
              className={({ isActive }) =>
                `${isNew ? 'flex min-h-11 items-center px-4 text-base' : 'block px-3 py-2 text-sm'} whitespace-nowrap font-semibold rounded-xl ${
                  isActive ? 'bg-primary text-white' : 'text-gray-600 hover:bg-gray-100'
                }`
              }
            >
              {link.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
};

export default ProNav;
