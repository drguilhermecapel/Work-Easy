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
const labels = (auth: AuthContextType) => navModelFor(auth).items.map(i => i.label);

describe('navModelFor', () => {
  it('takes Plantões and the demo ride rehearsal out of the menu when their surfaces are off', () => {
    const off = { staffing: false, rideExtras: true, ensaio: false, prototypes: true };
    expect(navModelFor(backend({ session }), off).items.map(i => i.label)).not.toContain('Plantões');
    expect(labels(backend({ session }))).toContain('Plantões');
    const demo = { mode: 'demo', user: persona, switchRole: () => {}, isAuthenticated: true, loading: false } as AuthContextType;
    expect(navModelFor(demo, off).items.map(i => i.label)).not.toContain('Ensaio de corrida');
    expect(navModelFor(demo).items.map(i => i.label)).toContain('Ensaio de corrida');
  });

  it('keeps the demo menu for each demo persona', () => {
    const demo = (type: UserType) =>
      ({ mode: 'demo', user: { ...persona, type }, switchRole: () => {}, isAuthenticated: true, loading: false }) as AuthContextType;
    expect(labels(demo(UserType.CLIENT))).toEqual(['Categorias', 'Buscar', 'Meus Pedidos', 'Ensaio de corrida']);
    expect(navModelFor(demo(UserType.CLIENT)).cta?.to).toBe('/register-provider');
    expect(labels(demo(UserType.PROVIDER))).toEqual(['Meu Painel']);
    expect(navModelFor(demo(UserType.PROVIDER)).cta).toBeNull();
  });

  it('shows a visitor only what works without an account', () => {
    const model = navModelFor(backend({}));
    expect(model.items.map(i => i.to)).toEqual(['/categorias', '/pedido', '/corridas']);
    expect(model.cta?.to).toBe('/para-profissionais');
  });

  it('shows a signed-in client the client areas and the way to become a provider', () => {
    const model = navModelFor(backend({ session }));
    expect(model.items.map(i => i.to)).toEqual(['/categorias', '/pedido', '/pedidos', '/atendimentos', '/plantoes', '/corridas']);
    expect(model.cta?.to).toBe('/para-profissionais');
  });

  it('lists the care line only for accounts already in it (D12)', () => {
    expect(labels(backend({ session }))).not.toContain('Cuidado');
    expect(labels(backend({ session, careAccess: true }))).toContain('Cuidado');
    const caregiver = { session, provider: { id: 'p' } as BackendAuth['provider'] };
    expect(labels(backend(caregiver))).toContain('Plantões');
    expect(labels(backend(caregiver))).not.toContain('Cuidado');
    expect(navModelFor(backend({ ...caregiver, careAccess: true })).items.map(i => i.to)).toContain('/pro/plantoes');
  });

  it('shows a provider the professional tools and no more call to action', () => {
    const model = navModelFor(backend({ session, provider: { id: 'p' } as BackendAuth['provider'] }));
    expect(model.items.map(i => i.to)).toEqual(['/pro', '/pro/pedidos', '/pro/agenda', '/atendimentos', '/pedido', '/plantoes', '/corridas']);
    expect(model.cta).toBeNull();
  });

  it('adds the admin area only for admins', () => {
    expect(labels(backend({ session }))).not.toContain('Administração');
    const admin = navModelFor(backend({ session, isAdmin: true }));
    expect(admin.items.at(-1)).toEqual({ label: 'Administração', to: '/admin' });
  });

  it('never links to a route that does not exist in the app', () => {
    const every = [
      backend({}),
      backend({ session }),
      backend({ session, provider: { id: 'p' } as BackendAuth['provider'], isAdmin: true }),
    ].flatMap(a => [...navModelFor(a).items, ...(navModelFor(a).cta ? [navModelFor(a).cta!] : [])]);
    for (const { to } of every) expect(to).toMatch(/^\/[a-z-/]*$/);
  });
});

describe('prototype routes', () => {
  it('are never linked by the menu of a build with a backend', () => {
    const every = [
      backend({}),
      backend({ session }),
      backend({ session, provider: { id: 'p' } as BackendAuth['provider'] }),
      backend({ session, provider: { id: 'p' } as BackendAuth['provider'], isAdmin: true }),
    ].flatMap(a => [...navModelFor(a).items, ...(navModelFor(a).cta ? [navModelFor(a).cta!] : [])]);
    expect(every.length).toBeGreaterThan(0);
    for (const { to } of every) expect(isPrototypePath(to), to).toBe(false);
  });

  it('are what the demo menu links to (self-check of the list)', () => {
    const demo = { mode: 'demo', user: persona, switchRole: () => {}, isAuthenticated: true, loading: false } as AuthContextType;
    const links = [...navModelFor(demo).items, navModelFor(demo).cta!];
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
