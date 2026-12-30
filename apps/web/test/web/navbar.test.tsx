import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { AuthProvider } from '../../contexts/AuthContext';
import type { AuthContextType, BackendAuth } from '../../contexts/AuthContext';
import Navbar from '../../components/Navbar';
import { isNavActive, navModelFor } from '../../components/navItems';
import { PROTOTYPE_PATHS, isPrototypePath } from '../../pages/prototype/paths';
import { UserType } from '../../types';

const persona = { id: 'u', name: 'Pessoa', type: UserType.CLIENT, isHealthProfessional: false };

const backend = (patch: Partial<BackendAuth>): AuthContextType =>
  ({
    mode: 'backend',
    user: persona,
    switchRole: () => {},
    isAuthenticated: false,
    loading: false,
    session: null,
    authUser: null,
    profile: null,
    provider: null,
    isAdmin: false,
    careAccess: false,
    signInWithOtp: async () => {},
    verifyOtp: async () => null,
    signOut: async () => {},
    refreshProfile: () => {},
    ...patch,
  }) as BackendAuth;

const session = {} as Session;
const provider = { id: 'p' } as BackendAuth['provider'];
const demo = (type: UserType = UserType.CLIENT) =>
  ({ mode: 'demo', user: { ...persona, type }, switchRole: () => {}, isAuthenticated: true, loading: false }) as AuthContextType;

// The menus with a backend are in test/web/nav-jornada.test.tsx
describe('navModelFor, the demo', () => {
  it('keeps the menu of each persona', () => {
    const labels = (auth: AuthContextType) => navModelFor(auth).items.map(i => i.label);
    expect(labels(demo())).toEqual(['Categorias', 'Buscar', 'Meus Pedidos']);
    expect(navModelFor(demo()).cta?.to).toBe('/register-provider');
    expect(labels(demo(UserType.PROVIDER))).toEqual(['Meu Painel']);
    expect(navModelFor(demo(UserType.PROVIDER)).cta).toBeNull();
  });
});

describe('prototype routes', () => {
  it('are never linked by the menu of a build with a backend', () => {
    const every = [backend({}), backend({ session }), backend({ session, provider }), backend({ session, provider, isAdmin: true })].flatMap(a => {
      const { items, cta } = navModelFor(a, { rides: true });
      return [...items, ...(cta ? [cta] : [])];
    });
    expect(every.length).toBeGreaterThan(0);
    for (const { to } of every) expect(isPrototypePath(to), to).toBe(false);
  });

  it('are what the demo menu links to (self-check of the list)', () => {
    const links = [...navModelFor(demo()).items, navModelFor(demo()).cta!];
    expect(links.filter(({ to }) => isPrototypePath(to)).map(({ to }) => to)).toEqual(['/search', '/dashboard', '/register-provider']);
  });

  it('are matched with their sub-paths and query strings, and nothing else', () => {
    expect(PROTOTYPE_PATHS.length).toBeGreaterThan(0);
    expect(isPrototypePath('/doctor/doc-1')).toBe(true);
    expect(isPrototypePath('/search?q=a')).toBe(true);
    expect(isPrototypePath('/profile/me#x')).toBe(true);
    expect(isPrototypePath('/searching')).toBe(false);
    expect(isPrototypePath('/pro/cadastro')).toBe(false);
    expect(isPrototypePath('/')).toBe(false);
  });
});

describe('isNavActive', () => {
  it('matches a whole section, but the home link only exactly', () => {
    expect(isNavActive('/', '/')).toBe(true);
    expect(isNavActive('/pro/agenda', '/')).toBe(false);
    expect(isNavActive('/pro/agenda', '/pro')).toBe(true);
    expect(isNavActive('/pro', '/pro')).toBe(true);
    expect(isNavActive('/produtos', '/pro')).toBe(false);
  });
});

describe('Navbar (demo mode)', () => {
  it('renders the demo links and the role switcher', () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/']}>
          <Navbar />
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(screen.getAllByRole('link', { name: 'Categorias' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Prestador' }).length).toBeGreaterThan(0);
  });
});
