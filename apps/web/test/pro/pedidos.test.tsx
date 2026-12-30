import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import { proposta } from '../../copy/trabalho/proposta';
import { formatCents } from '../../lib/money';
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
  localStorage.clear();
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

const PRICE = proposta.preco('R$');
/** The form of the request, with the day already answered. */
const open = async (user: ReturnType<typeof userEvent.setup>) => {
  renderPro('/pro/pedidos');
  await user.click(await screen.findByRole('button', { name: t.mandarPreco }));
  await user.click(screen.getByRole('radio', { name: 'Amanhã' }));
};

// The list, its answers and the mistakes of the form are in pedidos-ao-vivo and modo-simples. Here, the privacy of the client
// and what happens to a price on its way.
describe('/pro/pedidos: sending a price', () => {
  it('shows a request without the contact of the client', async () => {
    renderPro('/pro/pedidos');
    const card = (await screen.findByRole('heading', { name: /Diarista/ })).closest('li') as HTMLElement;
    expect(card).toHaveTextContent('Faxina de apartamento de 2 quartos');
    expect(card.textContent).not.toMatch(/telefone|e-mail|@|\(\d\d\)/i);
  });

  it('takes a last day for the price, which counts whole in São Paulo', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.type(screen.getByLabelText(PRICE), '180,00');
    fireEvent.change(screen.getByLabelText(t.valeAte), { target: { value: '2031-03-10' } });
    await user.click(screen.getByRole('button', { name: t.enviarPreco }));
    await waitFor(() => expect(proposals).toHaveLength(1));
    expect(proposals[0]).toMatchObject({ request_id: 'req-1', provider_id: 'prov-1', price_cents: 18000, valid_until: '2031-03-11T02:59:59.000Z' });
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
    await open(user);
    await user.click(screen.getByText('Mais opções'));
    await user.click(screen.getByRole('button', { name: 'Sugerir itens com IA' }));
    expect(await screen.findByLabelText('Descreva o serviço')).toHaveValue(REQUEST.description);
    await user.click(screen.getByRole('button', { name: 'Gerar sugestão' }));
    expect(await screen.findByText('Há produtos disponíveis?')).toBeInTheDocument();
    expect(screen.getByLabelText(PRICE)).toHaveValue('');
    expect(screen.getByLabelText(proposta.mensagem)).toMatchObject({ value: expect.stringContaining('Limpeza do apartamento') });
    expect(proposals).toEqual([]);
    await user.type(screen.getByLabelText(PRICE), '150,00');
    await user.click(screen.getByRole('button', { name: t.enviarPreco }));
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
    await open(user);
    await user.type(screen.getByLabelText(PRICE), '180');
    fireEvent.change(screen.getByLabelText(t.valeAte), { target: { value: '2031-03-10' } });
    await user.click(screen.getByRole('button', { name: t.enviarPreco }));

    expect(await screen.findByText(/Você mandou R\$\s180,00/)).toBeInTheDocument();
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
    await open(user);
    await user.type(screen.getByLabelText(PRICE), '180');
    await user.click(screen.getByRole('button', { name: t.enviarPreco }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Este pedido já recebeu o número máximo de propostas.');
    expect(screen.getByLabelText(PRICE)).toHaveValue('180');
  });

  it('keeps the form and avoids a write when the device is offline', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.type(screen.getByLabelText(PRICE), '180');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await user.click(screen.getByRole('button', { name: t.enviarPreco }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Você está sem conexão com a internet.');
    expect(screen.getByLabelText(PRICE)).toHaveValue('180');
    expect(fake.tableCalls.some(call => call.table === 'proposals' && call.op === 'insert')).toBe(false);
  });

  it('translates proposal_limit and request_not_open', async () => {
    const base = fake.tables.proposals;
    fake.tables.proposals = (call: TableCall) => (call.op === 'insert' ? ruleError('proposal_limit') : base(call));
    const user = userEvent.setup();
    await open(user);
    await user.type(screen.getByLabelText(PRICE), '180');
    const submit = () => screen.getByRole('button', { name: t.enviarPreco });
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('Este pedido já recebeu o número máximo de propostas.');

    fake.tables.proposals = (call: TableCall) => (call.op === 'insert' ? ruleError('request_not_open') : base(call));
    await user.click(submit());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Este pedido não está mais aberto.'));
  });

  it('does not offer a subscription if an old server rejects a proposal', async () => {
    const base = fake.tables.proposals;
    fake.tables.proposals = call => call.op === 'insert' ? ruleError('free_proposal_limit') : base(call);
    const user = userEvent.setup();
    await open(user);
    await user.type(screen.getByLabelText(PRICE), '150');
    await user.click(screen.getByRole('button', { name: t.enviarPreco }));
    expect(await screen.findByRole('alert')).not.toHaveTextContent(/plano Pro|plano grátis|propostas grátis/);
  });
});

describe('/pro/pedidos: what is left after the commission', () => {
  it.each([
    [true, true, '2024-01-01', true],
    [false, true, '2024-01-01', false],
    [true, false, null, false],
    [true, true, '2099-01-01', false],
  ])('active=%s, accepted=%s, applies from=%s', async (enabled, signed, applies, showFee) => {
    fake.rpcs.service_commission_options = () => ok([{
      occupation_slug: REQUEST.occupation_slug, version: 'r1', charging_enabled: enabled,
      terms_reference: 'https://terms.example.test/r1', accepted_at: signed ? '2024-01-01' : null, applies_from: applies,
    }]);
    const user = userEvent.setup();
    await open(user);
    await user.type(screen.getByLabelText(PRICE), '180,09');
    if (showFee) {
      expect(screen.getByText(t.recebe(formatCents(16209)), { normalizer: text => text })).toBeInTheDocument();
      expect(screen.getByText(t.comissao(formatCents(1800)), { normalizer: text => text })).toBeInTheDocument();
    } else {
      expect(screen.queryByText(/162,09/)).not.toBeInTheDocument();
      expect(screen.getByLabelText(PRICE)).toHaveAccessibleDescription(t.tarifa);
    }
  });
});
