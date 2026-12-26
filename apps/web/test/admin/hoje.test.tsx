import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { hoje as t } from '../../copy/admin/hoje';
import { expectAccessibleScreen } from '../a11y/contract';

// The rides are part of the site here (surface_rides); what the site is without them is in test/web/sem-mobilidade.test.tsx
vi.mock('../../lib/useRidesShown', () => ({ useRidesShown: () => ({ shown: true, loading: false }) }));
vi.mock('../../lib/supabase', async () => {
  const { createAdminFake, current } = await import('./fake');
  return { supabase: createAdminFake(() => current.world), backendEnabled: true };
});

const { callsOf, renderAdmin, resetWorld } = await import('./harness');

// Plan LO-05: "Hoje" is the entry of the administration.
const zero = {
  providers_to_review: 0, occupations_to_approve: 0, requests_without_proposal: 0, payments_to_review: 0,
  open_disputes: 0, open_reports: 0, waitlist: 0, ride_proposals: 0,
};
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const answer = (over: Record<string, unknown> = {}) => ({ counts: zero, waitlist_top: null, requests: [], rides_on: false, ...over });

describe('Hoje (plan LO-05)', () => {
  beforeEach(() => {
    resetWorld();
  });

  it('tells how much of the account belongs to other people (DD240)', async () => {
    resetWorld({ tables: { admin_today: [answer({ held: { cents: 123456, to_refund: 0, stuck: 1, unanswered: 2 } })] } });
    renderAdmin('/admin');
    expect(await screen.findByText(/1\.234,56.*Não retire esse valor/)).toBeInTheDocument();
    expect(screen.getByText(t.retidoLinhas.stuck(1))).toBeInTheDocument();
    expect(screen.getByText(t.retidoLinhas.unanswered(2))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.retidoVer })).toHaveAttribute('href', '/admin/pagamentos');
  });

  it('is the entry of /admin, with one tap from each counter to its list', async () => {
    resetWorld({ tables: { admin_today: [answer({
      counts: { ...zero, providers_to_review: 2, open_disputes: 1, payments_to_review: 3, ride_proposals: 1, waitlist: 4, requests_without_proposal: 1 },
      waitlist_top: { neighborhood: 'Saúde', entries: 3 },
      requests: [{ id: 'r1', occupation: 'diarista', occupation_name: 'Diarista', neighborhood: 'Moema', created_at: hoursAgo(5), urgent: true }],
    })] } });
    const { container } = renderAdmin('/admin');
    expect(await screen.findByRole('heading', { name: t.titulo, level: 1 })).toBeInTheDocument();
    const list = within(await screen.findByRole('list', { name: t.pendencias }));
    expect(list.getAllByRole('link')).toHaveLength(6);
    expect(list.getByRole('link', { name: /2 Cadastros para analisar/ })).toHaveAttribute('href', '/admin/prestadores');
    expect(list.getByRole('link', { name: /1 Disputas abertas/ })).toHaveAttribute('href', '/admin/disputas');
    expect(list.getByRole('link', { name: /3 Pagamentos para revisar/ })).toHaveAttribute('href', '/admin/pagamentos');
    expect(list.getByRole('link', { name: /1 Liberações esperando a segunda pessoa/ })).toHaveAttribute('href', '/admin/corridas/liberacao');
    expect(list.getByRole('link', { name: /4 Pessoas na lista de espera.*Saúde \(3\)/ })).toBeInTheDocument();
    expect(list.getByRole('link', { name: /1 Pedidos sem proposta/ })).toHaveAttribute('href', '#pedidos-parados');
    expect(screen.getByText('Diarista · Moema')).toBeInTheDocument();
    expect(screen.getByText('Aberto há 5 h')).toBeInTheDocument();
    expect(screen.getByText(t.urgente)).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.verPainel })).toHaveAttribute('href', '/admin/painel');
    expect(callsOf('admin_today')).toHaveLength(1);
    expectAccessibleScreen(container);
  });

  it('says there is nothing to do on an empty day', async () => {
    resetWorld({ tables: { admin_today: [answer({ rides_on: true })] } });
    renderAdmin('/admin');
    expect(await screen.findByText(t.tudoEmDia)).toBeInTheDocument();
    expect(screen.getByText(t.semPedidos)).toBeInTheDocument();
    expect(screen.queryByText(t.corridasDesligadas)).not.toBeInTheDocument();
  });

  it('shows the grouped menu: Hoje and 3 groups, rides folded outside their pages', async () => {
    resetWorld({ tables: { admin_today: [answer()] } });
    renderAdmin('/admin');
    await screen.findByRole('heading', { name: t.titulo, level: 1 });
    const menu = within(screen.getByRole('navigation', { name: 'Administração' }));
    expect(menu.getByRole('link', { name: 'Hoje' })).toHaveAttribute('aria-current', 'page');
    expect(menu.getByRole('list', { name: 'Serviços' })).toBeInTheDocument();
    expect(menu.getByRole('list', { name: 'Sistema' })).toBeInTheDocument();
    expect(menu.getByText('Corridas', { selector: 'summary' }).closest('details')).not.toHaveAttribute('open');
    expect(menu.getByRole('link', { name: 'Painel' })).toHaveAttribute('href', '/admin/painel');
    expect(await screen.findByText(t.corridasDesligadas)).toBeInTheDocument();
  });

  it('opens the ride group on a ride page', async () => {
    renderAdmin('/admin/corridas/liberacao');
    const summary = await screen.findByText('Corridas', { selector: 'summary' });
    expect(summary.closest('details')).toHaveAttribute('open');
  });

  it('a person who is not an administrator never reads it', async () => {
    resetWorld({ isAdmin: false });
    renderAdmin('/admin');
    expect(await screen.findByRole('heading', { name: 'Acesso restrito' })).toBeInTheDocument();
    expect(callsOf('admin_today')).toHaveLength(0);
  });
});
