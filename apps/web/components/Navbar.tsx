import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, Bell, Briefcase, LogIn, Route } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import Avatar from './Avatar';
import { UserType } from '../types';
import { WORK_MENU, isNavActive, isWorking, navModelFor, type NavItem } from './navItems';
import { DEFAULT_SETTINGS, loadPublicSettings } from '../config/features';
import { useAsync } from '../lib/useAsync';
import { useSimpleNav } from '../lib/useSimpleNav';

const Navbar: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [isOpen, setIsOpen] = useState(false);
  const { pathname } = useLocation();
  const auth = useAuth();
  const { user, switchRole } = auth;
  const demo = auth.mode === 'demo';
  // surface_* switches; until the server answers, these links stay hidden (DEFAULT_SETTINGS)
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const mode = useSimpleNav();
  const working = isWorking(auth, mode, pathname);
  const nav = working ? { items: WORK_MENU, cta: null } : navModelFor(auth, settings.data?.surfaces ?? DEFAULT_SETTINGS.surfaces, mode);
  // Who works has their own "Início" among the items
  const links: NavItem[] = working ? WORK_MENU : [{ label: 'Início', to: '/' }, ...nav.items];
  // The simple menus already have "Minha conta": no second way to the same page
  const accountListed = nav.items.some(item => item.to === '/conta');
  // With a backend the menu can hold up to seven links, so it needs the wider breakpoint
  const accountName = demo ? user.name : auth.profile?.full_name || 'Minha conta';
  // On a phone the simple menu is the bar at the bottom: a second one up here, with the same places, only adds doubt (DD237)
  const barOnly = mode.simple && !demo;
  // The simple site has one name, drawn the same way on every page: another one on the rides reads as another site (DD237)
  const ownBrand = compact && !mode.simple;
  const menuButtonAt = `${barOnly ? 'max-md:hidden ' : ''}${compact ? '' : demo ? 'md:hidden' : auth.session ? 'xl:hidden' : 'lg:hidden'}`;

  return (
    <nav aria-label="Principal" className="bg-white shadow-xs sticky top-[env(safe-area-inset-top)] z-50 print:hidden">
      <div className={compact ? "mx-auto px-4 sm:px-6 lg:px-9" : "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"}>
        <div className={`flex justify-between ${compact ? 'h-14' : 'h-16'}`}>
          <div className="flex items-center">
            <Link to="/" className="shrink-0 flex min-h-11 items-center">
              {ownBrand && <span aria-hidden="true" className="mr-2 grid size-8 place-items-center rounded-[10px] bg-primary text-white"><Route size={19} strokeWidth={2.5} /></span>}
              <span className={ownBrand ? 'text-xl font-extrabold tracking-tight text-slate-950' : 'text-2xl font-bold text-primary'}>WorkEasy</span>
            </Link>

            {/* Role Switcher for Demo - Hidden on Mobile to avoid clutter, visible on Desktop */}
            {demo && !compact && <div className="hidden lg:flex ml-8 bg-gray-100 rounded-full p-1 items-center">
               <button 
                 onClick={() => switchRole(UserType.CLIENT)}
                 className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${user.type === UserType.CLIENT ? 'bg-white shadow-sm text-primary' : 'text-gray-600'}`}
               >
                 Cliente
               </button>
               <button 
                 onClick={() => switchRole(UserType.PROVIDER, false)}
                 className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${user.type === UserType.PROVIDER && !user.isHealthProfessional ? 'bg-white shadow-sm text-primary' : 'text-gray-600'}`}
               >
                 Prestador
               </button>
               <button 
                 onClick={() => switchRole(UserType.PROVIDER, true)}
                 className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${user.isHealthProfessional ? 'bg-teal-500 shadow-sm text-white' : 'text-gray-600'}`}
               >
                 Médico
               </button>
            </div>}
          </div>
          
          {/* Desktop Menu */}
          <div className={`hidden ${compact ? '' : demo ? 'md:flex' : auth.session ? 'xl:flex' : 'lg:flex'} items-center space-x-4 2xl:space-x-6 ${mode.simple ? 'text-base' : 'text-sm'}`}>
            {links.map(item => (
              <Link
                key={item.to}
                to={item.to}
                className={`inline-flex min-h-11 items-center ${isNavActive(pathname, item.to, item.exact) ? 'text-primary font-bold' : 'text-gray-600'} hover:text-primary transition-colors`}
              >
                {item.label}
              </Link>
            ))}
            {nav.cta && (
              <Link
                to={nav.cta.to}
                className="flex min-h-11 items-center gap-1 font-medium bg-primary/5 text-primary px-3 rounded-full hover:bg-primary/10 transition-colors"
              >
                <Briefcase size={16} /> {nav.cta.label}
              </Link>
            )}
            {demo && user.type === UserType.PROVIDER && user.isHealthProfessional && (
              <span className="bg-teal-100 text-teal-800 text-xs px-2 py-1 rounded-sm border border-teal-200">
                CRM informado (não verificado)
              </span>
            )}

            <div className="flex items-center space-x-4 ml-2">
              {demo && (
                <button className="text-gray-500 hover:text-primary relative" aria-label="Notificações">
                  <Bell size={20} />
                  <span className="absolute top-0 right-0 block h-2 w-2 rounded-full ring-2 ring-white bg-red-500 transform translate-x-1/2 -translate-y-1/2"></span>
                </button>
              )}
              {!demo && !auth.session ? (
                <Link to="/entrar" className="flex min-h-11 items-center gap-1 font-medium text-primary hover:underline">
                  <LogIn size={16} /> Entrar
                </Link>
              ) : (
                !accountListed && (
                  <Link
                    to={demo ? '/profile/me' : '/conta'}
                    className="flex items-center space-x-2 text-gray-700 hover:text-primary"
                  >
                    {/* The name comes from the text, not from aria-label: the visible initials stay part of it (WCAG 2.5.3) */}
                    <Avatar name={accountName} className="w-8 h-8 text-xs border border-gray-200" />
                    <span className="sr-only">Perfil de {accountName}</span>
                  </Link>
                )
              )}
            </div>
          </div>

          {/* The one place of who works that has no room in the bar */}
          {barOnly && working && (
            <Link to="/conta" className="flex min-h-11 items-center text-base font-medium text-gray-600 hover:text-primary md:hidden">
              Minha conta
            </Link>
          )}

          {/* Mobile menu button */}
          <div className={`flex items-center ${menuButtonAt}`}>
            <button
              onClick={() => setIsOpen(!isOpen)}
              aria-label={isOpen ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={isOpen}
              className="inline-flex min-h-11 min-w-11 items-center justify-center p-2 rounded-md text-gray-600 hover:text-gray-700 hover:bg-gray-100"
            >
              {isOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      {isOpen && (
        <div className={`${menuButtonAt} bg-white border-t border-gray-100 max-h-[75dvh] overflow-y-auto`}>
          <div className="px-2 pt-2 pb-3 space-y-1 sm:px-3">
            {demo && (
              <div className="flex gap-2 p-2 bg-gray-50 rounded-lg mb-2">
                <button onClick={() => switchRole(UserType.CLIENT)} className={`flex-1 py-1 text-xs rounded-sm ${user.type === UserType.CLIENT ? 'bg-white shadow-sm' : ''}`}>Cliente</button>
                <button onClick={() => switchRole(UserType.PROVIDER, false)} className={`flex-1 py-1 text-xs rounded-sm ${user.type === UserType.PROVIDER && !user.isHealthProfessional ? 'bg-white shadow-sm' : ''}`}>Prestador</button>
                <button onClick={() => switchRole(UserType.PROVIDER, true)} className={`flex-1 py-1 text-xs rounded-sm ${user.isHealthProfessional ? 'bg-teal-500 text-white shadow-sm' : ''}`}>Médico</button>
              </div>
            )}

            {[...links, ...(nav.cta ? [nav.cta] : [])].map(item => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setIsOpen(false)}
                className={`flex min-h-11 items-center px-3 py-2 rounded-md text-base font-medium hover:text-primary hover:bg-gray-50 ${
                  isNavActive(pathname, item.to, item.exact) ? 'text-primary' : 'text-gray-700'
                }`}
              >
                {item.label}
              </Link>
            ))}

            {!demo && !auth.session ? (
              <Link
                to="/entrar"
                onClick={() => setIsOpen(false)}
                className="flex min-h-11 items-center px-3 py-2 rounded-md text-base font-medium text-primary hover:bg-gray-50"
              >
                Entrar
              </Link>
            ) : (
              !accountListed && (
                <Link
                  to={demo ? '/profile/me' : '/conta'}
                  onClick={() => setIsOpen(false)}
                  className="flex min-h-11 items-center px-3 py-2 rounded-md text-base font-medium text-gray-700 hover:text-primary hover:bg-gray-50"
                >
                  {demo ? 'Meu Perfil' : 'Minha conta'}
                </Link>
              )
            )}
          </div>
        </div>
      )}
    </nav>
  );
};

export default Navbar;
