import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BOOKING_ID, PROVIDER_ID } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createAdminFake, current } = await import('./fake');
  return { supabase: createAdminFake(() => current.world), backendEnabled: true };
});

const { callsOf, fake, renderAdmin, resetWorld } = await import('./harness');

describe('disputas', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    resetWorld();
  });

  const open = async () => {
    renderAdmin('/admin/disputas');
    await screen.findByRole('heading', { name: 'Diarista' });
  };

  it('shows the dispute, its payments and the events of the booking', async () => {
    await open();
    expect(screen.getByText('R$ 180,00')).toBeInTheDocument();
    expect(screen.getAllByText('Cris Cliente').length).toBeGreaterThan(0);
    expect(screen.getByText('Recebido')).toBeInTheDocument();
    const events = (await screen.findByText('Criado como solicitado')).closest('ol') as HTMLElement;
    expect(within(events).getByText('Criado como solicitado')).toBeInTheDocument();
    expect(within(events).getByText('Concluído → Em contestação')).toBeInTheDocument();
    expect(within(events).getByText('Motivo: O serviço não foi feito.')).toBeInTheDocument();
    expect(within(events).getAllByText(/Cliente · /)).toHaveLength(2);
  });

  it('links the provider of the dispute to its page', async () => {
    await open();
    expect(screen.getByRole('link', { name: 'Dr. Paulo Cardio' })).toHaveAttribute('href', `/admin/prestadores/${PROVIDER_ID}`);
  });

  it('prepares a minimal handoff from current booking and payment sources without taking action', async () => {
    const world = resetWorld();
    await open();
    expect(screen.queryByRole('textbox', { name: 'Rascunho para atendimento humano' })).not.toBeInTheDocument();
    world.tables.admin_open_disputes[0].payment_statuses = ['confirmed', 'confirmed'];
    world.tables.booking_events.push({
      id: 'ev-other', booking_id: 'other-booking', to_status: 'canceled', at: '2026-10-13T14:00:00Z',
    });
    await user.click(screen.getByRole('button', { name: 'Preparar encaminhamento' }));

    const draft = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Rascunho para atendimento humano' });
    expect(draft).toHaveAttribute('readonly');
    expect(draft.value).toContain(BOOKING_ID);
    expect(draft.value).toContain('Valor registrado do serviço — R$');
    expect(draft.value).toContain('Pagamentos no app — Confirmado');
    expect(draft.value).not.toContain('Confirmado, Confirmado');
    expect(draft.value).toContain('Evento anterior — Solicitado');
    expect(draft.value).toContain('Em contestação desde 12/10/2026 11:00');
    expect(draft.value).toContain('Fontes — Disputas abertas e eventos do atendimento');
    expect(draft.value).not.toMatch(/Cris Cliente|Paulo Cardio|O serviço não foi feito|other-booking|Cancelado/);
    expect(fake.tableCalls.find(call => call.table === 'admin_open_disputes' && call.single)?.filters).toEqual([['eq', 'booking_id', BOOKING_ID]]);
    const lookup = fake.tableCalls.find(call => call.table === 'booking_events' && call.columns === 'to_status, at');
    expect(lookup?.filters).toEqual([['eq', 'booking_id', BOOKING_ID]]);
    expect(callsOf('admin_resolve_dispute')).toHaveLength(0);
    expect(fake.functionCalls).toHaveLength(0);
  });

  it.each(['closed', 'events changed', 'access denied', 'missing timestamp'])(
    'drops the previous draft when a refresh cannot confirm the context (%s)', async change => {
      const world = resetWorld();
      await open();
      await user.click(screen.getByRole('button', { name: 'Preparar encaminhamento' }));
      await screen.findByRole('textbox', { name: 'Rascunho para atendimento humano' });

      if (change === 'closed') world.tables.admin_open_disputes = [];
      if (change === 'events changed') {
        world.tables.booking_events.push({ id: 'ev-closed', booking_id: BOOKING_ID, to_status: 'released', at: '2026-10-13T14:00:00Z' });
      }
      if (change === 'access denied') world.errors.admin_open_disputes = { code: '42501', message: 'permission denied' };
      if (change === 'missing timestamp') world.tables.admin_open_disputes[0].disputed_at = null;
      await user.click(screen.getByRole('button', { name: 'Atualizar contexto' }));
      expect(await screen.findByText(/Contexto indisponível/)).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Rascunho para atendimento humano' })).not.toBeInTheDocument();
      expect(callsOf('admin_resolve_dispute')).toHaveLength(0);
    },
  );

  it('drops the open draft after returning to the tab if access was revoked', async () => {
    const world = resetWorld();
    await open();
    await user.click(screen.getByRole('button', { name: 'Preparar encaminhamento' }));
    await screen.findByRole('textbox', { name: 'Rascunho para atendimento humano' });

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      world.errors.admin_open_disputes = { code: '42501', message: 'permission denied' };
      fireEvent(document, new Event('visibilitychange'));
      expect(fake.tableCalls.filter(call => call.table === 'admin_open_disputes' && call.single)).toHaveLength(1);

      visibility.mockReturnValue('visible');
      fireEvent(document, new Event('visibilitychange'));
      expect(await screen.findByText(/Contexto indisponível/)).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Rascunho para atendimento humano' })).not.toBeInTheDocument();
      expect(fake.tableCalls.filter(call => call.table === 'admin_open_disputes' && call.single)).toHaveLength(2);
      expect(callsOf('admin_resolve_dispute')).toHaveLength(0);
    } finally {
      visibility.mockRestore();
    }
  });

  it('refuses to resolve a dispute without a reason, in the interface', async () => {
    await open();
    await user.click(screen.getByRole('button', { name: 'Liberar a favor do profissional' }));
    const form = screen.getByRole('form', { name: 'Encerrar a contestação a favor do profissional' });
    await user.click(within(form).getByRole('button', { name: 'Liberar atendimento' }));
    expect(within(form).getByText('Informe o motivo. Ele fica no histórico da ação.')).toBeInTheDocument();
    expect(callsOf('admin_resolve_dispute')).toHaveLength(0);

    await user.type(within(form).getByLabelText('Motivo da decisão (obrigatório)'), '    ');
    await user.click(within(form).getByRole('button', { name: 'Liberar atendimento' }));
    expect(callsOf('admin_resolve_dispute')).toHaveLength(0);
    // Still on the page, nothing changed
    expect(screen.getByRole('heading', { name: 'Diarista' })).toBeInTheDocument();
  });

  it('refuses the other outcome without a reason too', async () => {
    await open();
    await user.click(screen.getByRole('button', { name: 'Cancelar a favor do cliente' }));
    const form = screen.getByRole('form', { name: 'Encerrar a contestação a favor do cliente' });
    await user.click(within(form).getByRole('button', { name: 'Cancelar atendimento' }));
    expect(callsOf('admin_resolve_dispute')).toHaveLength(0);
  });

  it('resolves with the reason and takes the dispute off the list', async () => {
    await open();
    await user.click(screen.getByRole('button', { name: 'Cancelar a favor do cliente' }));
    const form = screen.getByRole('form', { name: 'Encerrar a contestação a favor do cliente' });
    expect(form).toHaveTextContent('depende de configuração do Asaas');
    await user.type(within(form).getByLabelText('Motivo da decisão (obrigatório)'), 'Cliente enviou fotos; serviço não feito.');
    await user.click(within(form).getByRole('button', { name: 'Cancelar atendimento' }));

    await waitFor(() => expect(callsOf('admin_resolve_dispute')).toHaveLength(1));
    expect(callsOf('admin_resolve_dispute')[0].args).toEqual({
      p_booking: BOOKING_ID,
      p_to: 'canceled',
      p_reason: 'Cliente enviou fotos; serviço não feito.',
    });
    expect(await screen.findByText('Nenhuma disputa aberta.')).toBeInTheDocument();
  });

  it('shows the translated server error when the booking is no longer disputed', async () => {
    fake.rpcs.admin_resolve_dispute = () => ({ data: null, error: { code: 'P0001', message: 'invalid_transition' } });
    await open();
    await user.click(screen.getByRole('button', { name: 'Liberar a favor do profissional' }));
    const form = screen.getByRole('form', { name: 'Encerrar a contestação a favor do profissional' });
    await user.type(within(form).getByLabelText('Motivo da decisão (obrigatório)'), 'Prestador comprovou o serviço.');
    await user.click(within(form).getByRole('button', { name: 'Liberar atendimento' }));
    expect(await within(form).findByText(/Esta mudança de situação não é permitida agora/)).toBeInTheDocument();
  });

  it('says there are no open disputes', async () => {
    (await import('./fake')).current.world.tables.admin_open_disputes = [];
    renderAdmin('/admin/disputas');
    expect(await screen.findByText('Nenhuma disputa aberta.')).toBeInTheDocument();
  });
});
