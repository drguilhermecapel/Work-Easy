import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { acceptedConsents, aiConsent, functionData, baseTables, isEq, ok, providerRow, ruleError, signInProvider, type ProFake, type TableCall } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

const REQUEST = {
  id: 'req-1',
  occupation_slug: 'diarista',
  neighborhood_id: 'nb-lapa',
  neighborhood_name: 'Lapa',
  description: 'Faxina de apartamento de 2 quartos',
  preferred_dates: 'Sábado de manhã',
  urgent: true,
  expires_at: '2030-02-08T12:00:00Z',
  created_at: '2030-02-01T12:00:00Z',
  proposal_count: 1,
  my_proposal_id: null as string | null,
  my_proposal_status: null as string | null,
};

let proposals: Array<Record<string, unknown>>;

beforeEach(() => {
  fake.reset();
  signInProvider(fake);
  proposals = [];
  fake.rpcs.open_requests_for_me = () => ok([REQUEST]);
  fake.tables = {
    ...baseTables({ provider: providerRow({ status: 'approved' }) }),
    platform_settings: () => ok([{ key: 'proposal_limit', value: 3 }]),
    proposals: (call: TableCall) => {
      if (call.op === 'insert') {
        const row = { id: 'p-new', status: 'sent', created_at: '2030-02-02T12:00:00Z', ...(call.payload as object) };
        proposals = [row, ...proposals];
        return ok(row);
      }
      if (call.op === 'update') {
        proposals = proposals.map(item => (isEq(call, 'id', item.id) ? { ...item, ...(call.payload as object) } : item));
        return ok(null);
      }
      return ok(proposals);
    },
  };
});

describe('/pro/pedidos', () => {
  it('explains why a provider that is not approved sees no requests, without asking the database', async () => {
    fake.tables.providers = () => ok(providerRow({ status: 'pending_review' }));
    renderPro('/pro/pedidos');
    expect(await screen.findByRole('heading', { name: 'Você ainda não recebe pedidos' })).toBeInTheDocument();
    expect(screen.getByText(/Sua documentação está em análise pela equipe do WorkEasy/)).toBeInTheDocument();
    expect(fake.rpcCalls.filter(call => call.name === 'open_requests_for_me')).toEqual([]);
  });

  it('shows an empty state with what to check', async () => {
    fake.rpcs.open_requests_for_me = () => ok([]);
    renderPro('/pro/pedidos');
    expect(await screen.findByText(/Nenhum pedido aberto para você agora/)).toBeInTheDocument();
    expect(screen.getByText('Você ainda não enviou propostas.')).toBeInTheDocument();
  });

  it('lists the requests without the client contact', async () => {
    renderPro('/pro/pedidos');
    const card = (await screen.findByRole('heading', { name: 'Diarista' })).closest('li') as HTMLElement;
    expect(within(card).getByText('Urgente')).toBeInTheDocument();
    expect(within(card).getByText('Lapa')).toBeInTheDocument();
    expect(within(card).getByText('Faxina de apartamento de 2 quartos')).toBeInTheDocument();
    expect(within(card).getByText('Quando: Sábado de manhã')).toBeInTheDocument();
    expect(within(card).getByText(/1 de 3 propostas já enviadas · pedido aberto até 08\/02\/2030/)).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/telefone|e-mail|@|\(\d\d\)/i);
    expect(screen.getByText(/O telefone e o e-mail do cliente não aparecem aqui/)).toBeInTheDocument();
  });

  it('sends a proposal with price, message and validity', async () => {
    const user = userEvent.setup();
    renderPro('/pro/pedidos');
    await user.click(await screen.findByRole('button', { name: 'Enviar proposta' }));
    await user.type(screen.getByLabelText('Seu preço (R$)'), '180,00');
    await user.type(screen.getByLabelText(/Mensagem para o cliente/), 'Posso ir no sábado às 8h.');
    fireEvent.change(screen.getByLabelText(/Proposta válida até/), { target: { value: '2031-03-10' } });
    await user.click(screen.getByRole('button', { name: 'Enviar proposta' }));

    await waitFor(() => expect(proposals).toHaveLength(1));
    expect(fake.tableCalls.find(call => call.table === 'proposals' && call.op === 'insert')?.payload).toEqual({
      request_id: 'req-1',
      provider_id: 'prov-1',
      price_cents: 18000,
      message: 'Posso ir no sábado às 8h.',
      // The whole last day counts: until 23:59:59 in São Paulo
      valid_until: '2031-03-11T02:59:59.000Z',
      // Not filled in on the form: the first day the provider can go is optional
      available_from: null,
    });
    // The list of sent proposals shows it
    expect(await screen.findByText('R$ 180,00', { selector: 'span.font-semibold' })).toBeInTheDocument();
    expect(screen.getByText('Posso ir no sábado às 8h.', { selector: 'p.whitespace-pre-line' })).toBeInTheDocument();
    expect(screen.getByText('Válida até 10/03/2031')).toBeInTheDocument();
  });

  it('uses the authorized request for an editable quote and keeps the normal proposal path', async () => {
    const user = userEvent.setup();
    fake.rpcs.ai_pilot_available = () => ok(true);
    fake.tables.consents = () => ok([aiConsent(), ...acceptedConsents()]);
    fake.functionsHandlers['quote-assist'] = () => functionData({
      intro: 'Olá! Segue a proposta.',
      items: [{ description: 'Limpeza geral', quantity: 1, unit: 'servico', unit_price_cents: null }],
      sections: { scope: 'Limpeza do apartamento', materials: '', exclusions: '', conditions: '', questions: ['Há produtos disponíveis?'] },
      notice: 'Revise antes de enviar.',
    });
    renderPro('/pro/pedidos');
    await user.click(await screen.findByRole('button', { name: 'Enviar proposta' }));
    await user.click(await screen.findByRole('button', { name: 'Sugerir itens com IA' }));
    expect(await screen.findByLabelText('Descreva o serviço')).toHaveValue(REQUEST.description);
    await user.click(screen.getByRole('button', { name: 'Gerar sugestão' }));
    expect(await screen.findByText('Há produtos disponíveis?')).toBeInTheDocument();
    expect(screen.getByLabelText('Seu preço (R$)')).toHaveValue('');
    expect(screen.getByLabelText(/Mensagem para o cliente/)).toMatchObject({ value: expect.stringContaining('Limpeza do apartamento') });
    expect(proposals).toEqual([]);
    await user.type(screen.getByLabelText('Seu preço (R$)'), '150,00');
    await user.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    await waitFor(() => expect(proposals[0]).toMatchObject({ request_id: REQUEST.id, price_cents: 15000 }));
  });

  it('confirms a proposal whose insert committed before the response was lost', async () => {
    const base = fake.tables.proposals;
    fake.tables.proposals = call => {
      if (call.op === 'insert') {
        const result = base(call);
        if (result.error) return result;
        return { data: null, error: { name: 'TypeError', message: 'Failed to fetch' } };
      }
      if (call.single === 'maybe' && isEq(call, 'request_id', 'req-1') && isEq(call, 'provider_id', 'prov-1')) {
        return ok({ ...proposals[0], valid_until: '2031-03-10T23:59:59-03:00' });
      }
      return base(call);
    };
    const user = userEvent.setup();
    renderPro('/pro/pedidos');
    await user.click(await screen.findByRole('button', { name: 'Enviar proposta' }));
    await user.type(screen.getByLabelText('Seu preço (R$)'), '180');
    fireEvent.change(screen.getByLabelText(/Proposta válida até/), { target: { value: '2031-03-10' } });
    await user.click(screen.getByRole('button', { name: 'Enviar proposta' }));

    expect(await screen.findByText('R$ 180,00', { selector: 'span.font-semibold' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(proposals).toHaveLength(1);
  });

  it('does not report a previous proposal with different terms as sent', async () => {
    const base = fake.tables.proposals;
    fake.tables.proposals = call => {
      if (call.op === 'insert') return ruleError('proposal_limit');
      if (call.single === 'maybe') return ok({
        price_cents: 15000, message: null, valid_until: null, available_from: null, status: 'sent',
      });
      return base(call);
    };
    const user = userEvent.setup();
    renderPro('/pro/pedidos');
    await user.click(await screen.findByRole('button', { name: 'Enviar proposta' }));
    await user.type(screen.getByLabelText('Seu preço (R$)'), '180');
    await user.click(screen.getByRole('button', { name: 'Enviar proposta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Este pedido já recebeu o número máximo de propostas.');
    expect(screen.getByLabelText('Seu preço (R$)')).toHaveValue('180');
  });

  it('keeps the form and avoids a write when the device is offline', async () => {
    const user = userEvent.setup();
    renderPro('/pro/pedidos');
    await user.click(await screen.findByRole('button', { name: 'Enviar proposta' }));
    await user.type(screen.getByLabelText('Seu preço (R$)'), '180');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await user.click(screen.getByRole('button', { name: 'Enviar proposta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Você está sem conexão com a internet.');
    expect(screen.getByLabelText('Seu preço (R$)')).toHaveValue('180');
    expect(fake.tableCalls.some(call => call.table === 'proposals' && call.op === 'insert')).toBe(false);
  });

  it('translates proposal_limit and request_not_open', async () => {
    const base = fake.tables.proposals;
    fake.tables.proposals = (call: TableCall) => (call.op === 'insert' ? ruleError('proposal_limit') : base(call));
    const user = userEvent.setup();
    renderPro('/pro/pedidos');
    await user.click(await screen.findByRole('button', { name: 'Enviar proposta' }));
    await user.type(screen.getByLabelText('Seu preço (R$)'), '180');
    const submit = () => screen.getByRole('button', { name: 'Enviar proposta' });
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('Este pedido já recebeu o número máximo de propostas.');

    fake.tables.proposals = (call: TableCall) => (call.op === 'insert' ? ruleError('request_not_open') : base(call));
    await user.click(submit());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Este pedido não está mais aberto.'));
  });

  it('tells a free provider who used the monthly allowance that the Pro has no limit', async () => {
    const base = fake.tables.proposals;
    fake.tables.proposals = (call: TableCall) => (call.op === 'insert' ? ruleError('free_proposal_limit') : base(call));
    const user = userEvent.setup();
    renderPro('/pro/pedidos');
    await user.click(await screen.findByRole('button', { name: 'Enviar proposta' }));
    await user.type(screen.getByLabelText('Seu preço (R$)'), '180');
    await user.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Você usou as propostas grátis deste mês\. No plano Pro .* ilimitadas/);
  });

  it('asks for a valid price before sending', async () => {
    const user = userEvent.setup();
    renderPro('/pro/pedidos');
    await user.click(await screen.findByRole('button', { name: 'Enviar proposta' }));
    await user.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe o preço em reais');
    expect(proposals).toEqual([]);
  });

  it('shows a request already answered instead of the form, and lets the provider withdraw while it is sent', async () => {
    proposals = [
      { id: 'p-1', request_id: 'req-1', provider_id: 'prov-1', price_cents: 17000, message: null, valid_until: null, status: 'sent', created_at: '2030-02-02T12:00:00Z' },
      { id: 'p-2', request_id: 'req-9', provider_id: 'prov-1', price_cents: 9000, message: null, valid_until: null, status: 'accepted', created_at: '2030-01-20T12:00:00Z' },
    ];
    fake.rpcs.open_requests_for_me = () => ok([{ ...REQUEST, my_proposal_id: 'p-1', my_proposal_status: 'sent' }]);
    const user = userEvent.setup();
    renderPro('/pro/pedidos');

    expect(await screen.findByText(/Você já enviou uma proposta de R\$\s170,00: enviada\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar proposta' })).not.toBeInTheDocument();
    expect(screen.getByText('Aceita pelo cliente')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver na agenda' })).toHaveAttribute('href', '/pro/agenda');

    await user.click(screen.getByRole('button', { name: 'Retirar proposta' }));
    await user.click(screen.getByRole('button', { name: 'Sim, retirar' }));
    await waitFor(() => expect(proposals[0].status).toBe('withdrawn'));
    expect(await screen.findByText('Retirada')).toBeInTheDocument();
  });
});

describe('/pro/pedidos: proposal allowance', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The allowance is one platform_settings row read by key; the public settings are the whole table. */
  const settings = (call: TableCall) =>
    call.single
      ? ok(isEq(call, 'key', 'free_proposals_per_month') ? { value: 5 } : null)
      : ok([{ key: 'proposal_limit', value: 3 }]);
  const sent = (id: string, status: string, createdAt: string) => ({
    id,
    request_id: `req-${id}`,
    provider_id: 'prov-1',
    price_cents: 9000,
    message: null,
    valid_until: null,
    status,
    created_at: createdAt,
  });

  it('shows the free proposals used this month on the free plan', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-22T15:00:00Z'));
    fake.tables.platform_settings = settings;
    proposals = [sent('this-month', 'sent', '2026-10-05T12:00:00Z'), sent('last-month', 'accepted', '2026-09-30T12:00:00Z')];
    renderPro('/pro/pedidos');
    expect(await screen.findByText(/Você usou 1 de 5 propostas grátis neste mês\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver o plano Pro' })).toHaveAttribute('href', '/pro/assinatura');
  });

  it('shows unlimited proposals on Pro, without reading the limit', async () => {
    fake.tables.providers = () => ok(providerRow({ status: 'approved', plan: 'pro' }));
    fake.tables.platform_settings = settings;
    renderPro('/pro/pedidos');
    expect(await screen.findByText('Propostas ilimitadas no plano Pro.')).toBeInTheDocument();
    expect(fake.tableCalls.some(call => call.table === 'platform_settings' && call.single)).toBe(false);
  });

  it('leaves the line out, and keeps the screen, when the limit cannot be read', async () => {
    fake.tables.platform_settings = (call: TableCall) =>
      call.single ? { data: null, error: { code: '42501', message: 'rls' } } : ok([{ key: 'proposal_limit', value: 3 }]);
    renderPro('/pro/pedidos');
    expect(await screen.findByRole('heading', { name: 'Diarista' })).toBeInTheDocument();
    expect(screen.queryByText(/propostas grátis/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
