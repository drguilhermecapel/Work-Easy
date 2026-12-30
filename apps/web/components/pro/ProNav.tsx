import React from 'react';
import { NavLink } from 'react-router-dom';
import { WORK_NAV } from '../navItems';

/** The four places of who works (plan QT-08), between a phone, where they are the bar at the bottom, and a wide screen, where they are the menu at the top. */
const ProNav: React.FC = () => (
  <nav aria-label="Ferramentas do profissional" className="max-md:hidden xl:hidden">
    <ul className="flex gap-1 w-max">
      {WORK_NAV.map(link => (
        <li key={link.to}>
          <NavLink
            to={link.to}
            end={link.exact}
            className={({ isActive }) =>
              `flex min-h-11 items-center px-4 text-base whitespace-nowrap font-semibold rounded-xl ${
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

export default ProNav;
