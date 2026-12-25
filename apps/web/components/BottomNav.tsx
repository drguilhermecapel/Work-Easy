import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Briefcase, CalendarDays, CirclePlus, ClipboardList, House, Route, User, Wallet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { WORK_NAV, bottomNavFor, isNavActive, isWorking, sideOf } from './navItems';
import { setRoleMode } from '../lib/roleMode';
import { useSimpleNav } from '../lib/useSimpleNav';

const icons = { home: House, ask: CirclePlus, rides: Route, work: Briefcase, orders: ClipboardList, account: User, agenda: CalendarDays, money: Wallet };

/**
 * Bar with the main destinations at the bottom of a phone screen (below md, where the Navbar
 * shows its menu button). AppShell reserves its height with max-md:pb-14. The demo provider
 * profile has its own action bar fixed to the bottom, so the bar stays out of that screen.
 */
const BottomNav: React.FC = () => {
  const { pathname } = useLocation();
  const auth = useAuth();
  const mode = useSimpleNav();
  const side = auth.mode === 'backend' && auth.provider ? sideOf(pathname) : null;
  useEffect(() => {
    if (side) setRoleMode(side);
  }, [side]);
  if (pathname.startsWith('/profile/')) return null;

  return (
    <nav
      aria-label="Navegação principal no celular"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <ul className="mx-auto flex max-w-md">
        {(isWorking(auth, mode, pathname) ? WORK_NAV : bottomNavFor(auth, mode)).map(item => {
          const active = isNavActive(pathname, item.to, item.exact);
          const Icon = icons[item.icon];
          return (
            // Not equal columns: "Meus serviços" needs more than a quarter of a small screen to stay on one line
            <li key={item.to} className="flex-auto">
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-center text-sm leading-tight ${active ? 'font-bold text-primary' : 'font-medium text-gray-600'}`}
              >
                <Icon size={22} aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default BottomNav;
