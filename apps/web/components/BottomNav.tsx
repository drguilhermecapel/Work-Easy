import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CalendarDays, ClipboardList, House, Route, User, Wallet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { WORK_NAV, bottomNavFor, isNavActive } from './navItems';
import { useSimpleNav } from '../lib/useSimpleNav';

const icons = { home: House, rides: Route, orders: ClipboardList, account: User, agenda: CalendarDays, money: Wallet };

/**
 * Bar with the main destinations at the bottom of a phone screen (below md, where the Navbar
 * shows its menu button). AppShell reserves its height with max-md:pb-14. The demo provider
 * profile has its own action bar fixed to the bottom, so the bar stays out of that screen.
 */
const BottomNav: React.FC = () => {
  const { pathname } = useLocation();
  const auth = useAuth();
  const { simple, work, role } = useSimpleNav();
  if (pathname.startsWith('/profile/')) return null;

  // Inside the work area the bar is the one of who works (plan QT-08)
  const working = work && auth.mode === 'backend' && Boolean(auth.provider) && isNavActive(pathname, '/pro');

  return (
    <nav
      aria-label="Navegação principal no celular"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <ul className="mx-auto flex max-w-md">
        {(working ? WORK_NAV : bottomNavFor(auth, simple, role, work)).map(item => {
          const active = working && item.to === '/pro' ? pathname === '/pro' : isNavActive(pathname, item.to);
          const Icon = icons[item.icon];
          return (
            <li key={item.to} className="flex-1">
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${active ? 'font-bold text-primary' : 'font-medium text-gray-600'}`}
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
