import { render, screen, within } from '@testing-library/react';
import { Suspense } from 'react';
import { MemoryRouter, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { adminRoutes } from '../../pages/admin/routes';
import { uso as t } from '../../copy/admin/uso';
import { AppError } from '../../lib/errors';
import type { RideUsage } from '../../services/rideUsage';
import { expectAccessibleScreen } from '../a11y/contract';

const answer = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'admin' }, loading: false, isAuthenticated: true, isAdmin: true }),
}));
vi.mock('../../services/rideUsage', async original => ({
  ...(await original<typeof import('../../services/rideUsage')>()),
  rideUsage: async () => { if (answer.value instanceof Error) throw answer.value; return answer.value; },
}));

const usage = (extra: Partial<RideUsage> = {}): RideUsage => ({
  environment: 'live',
  limits: [{ id: 'messages', used: 1_400_000, ceiling: 2_000_000 }, { id: 'connections', used: 139, ceiling: 200 },
    { id: 'drivers', used: 12, ceiling: 300 }, { id: 'rides', used: 0, ceiling: 300 }],
  days: [{ day: '2026-12-22', requests: 41, rides_completed: 1, heartbeats: 30_500, drivers_peak: 12, rides_peak: 4, offers: 50, offers_seen: 45,
    seen_p50_ms: 1840, seen_p90_ms: null, live_messages: 900, router_calls: 80, geocoder_calls: 95 }],
  ...extra,
});
const open = (value: unknown) => {
  answer.value = value;
  return render(<MemoryRouter initialEntries={['/admin/corridas/uso']}><Suspense fallback={null}><Routes>{adminRoutes}</Routes></Suspense></MemoryRouter>);
};

describe('uso e limites das corridas (plano DM-14)', () => {
  it('says how near each limit is, and what to do only from 70%', async () => {
    open(usage());
    expect(await screen.findByRole('heading', { level: 1, name: t.titulo })).toBeVisible();
    expect(await screen.findByText(t.de('1.400.000', '2.000.000', '70%'))).toBeVisible();
    expect(screen.getByRole('meter', { name: t.itens.messages.nome })).toHaveAttribute('value', '1400000');
    expect(screen.getAllByText(new RegExp('^' + t.perto))).toHaveLength(1);
    expect(screen.getByText(`${t.perto} ${t.itens.messages.agir}`)).toBeVisible();
    expect(screen.queryByText(t.ensaio)).toBeNull();
    expect(screen.getByRole('link', { name: t.menu })).toHaveAttribute('href', '/admin/corridas/uso');
    expectAccessibleScreen();
  });

  it('shows the numbers of a day, and says when one was not measured', async () => {
    open(usage({ environment: 'simulation' }));
    const day = within((await screen.findByText(t.linha('22/12/2026', 41, 1))).closest('details')!);
    expect(day.getByText(t.campos.heartbeats).nextSibling).toHaveTextContent('30.500');
    expect(day.getByText(t.campos.seen_p50_ms).nextSibling).toHaveTextContent('1,8 s');
    expect(day.getByText(t.campos.seen_p90_ms).nextSibling).toHaveTextContent(t.semMedida);
    expect(screen.getByText(t.ensaio)).toBeVisible();
  });

  it('without a day yet says when the first comes, and a failure is told', async () => {
    const view = open(usage({ days: [] }));
    expect(await screen.findByText(t.semDias)).toBeVisible();
    view.unmount();
    open(new AppError('network'));
    expect(await screen.findByRole('alert')).toBeVisible();
  });
});
