import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeSupabase } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { canStillDispute, keptReleaseAt, listMyBookings } = await import('../../services/bookings');
const { availableSlots, bookDirect, searchProviders } = await import('../../services/discovery');
const { createCharge } = await import('../../services/payments');
const { createRequest } = await import('../../services/requests');
const { createReview } = await import('../../services/reviews');
const { getQuoteByToken, isQuoteToken, lineTotalCents, respondQuote } = await import('../../services/publicQuotes');
const fake = supabase as unknown as FakeSupabase;

describe('the window of a dispute', () => {
  it('closes the dispute 7 days after the end of the period', () => {
    const end = new Date('2030-01-15T17:00:00Z');
    const booking = { when: { start: new Date('2030-01-15T16:00:00Z'), end } };
    expect(canStillDispute(booking, end.getTime() + 7 * 86_400_000)).toBe(true);
    expect(canStillDispute(booking, end.getTime() + 7 * 86_400_000 + 1)).toBe(false);
    expect(canStillDispute({ when: null }, 0)).toBe(false);
    // With the payment kept, for as long as the money is here (DD240)
    expect(canStillDispute(booking, end.getTime() + 30 * 86_400_000, true)).toBe(true);
  });

  it('dates the release of a kept payment from the end of the job or its mark as done, what comes last', () => {
    const when = { start: new Date('2030-01-15T16:00:00Z'), end: new Date('2030-01-15T17:00:00Z') };
    const done = (at: string) => ({ to_status: 'completed' as const, at });
    expect(keptReleaseAt({ when }, [done('2030-01-15T16:30:00Z')])).toEqual(new Date('2030-01-22T17:00:00Z'));
    expect(keptReleaseAt({ when }, [done('2030-01-16T10:00:00Z'), done('2030-02-01T10:00:00Z')])).toEqual(new Date('2030-02-08T10:00:00Z'));
    expect(keptReleaseAt({ when }, [])).toBeNull();
    expect(keptReleaseAt({ when: null }, [done('2030-01-16T10:00:00Z')])).toBeNull();
  });
});

describe('the bookings of a person', () => {
  beforeEach(() => fake.reset());

  it('are the ones they take part in, also for an administrator, who may read them all', async () => {
    await expect(listMyBookings('cli-1')).resolves.toEqual([]);
    expect(fake.tableCalls).toEqual([expect.objectContaining({
      table: 'bookings', op: 'select', filters: [['or', '', 'client_id.eq.cli-1,provider_id.eq.cli-1']],
    })]);
  });
});

describe('discovery service', () => {
  beforeEach(() => fake.reset());

  it('parses the slots of available_slots', async () => {
    fake.rpcs.available_slots = () => ({
      data: ['["2030-01-15 12:00:00+00","2030-01-15 13:00:00+00")', 'lixo'],
      error: null,
    });
    const slots = await availableSlots('prov-1', '2030-01-15', 60);
    expect(slots).toHaveLength(1);
    expect(slots[0].start.toISOString()).toBe('2030-01-15T12:00:00.000Z');
    expect(slots[0].end.toISOString()).toBe('2030-01-15T13:00:00.000Z');
  });

  it('treats a missing answer as no results', async () => {
    expect(await searchProviders({ occupation: 'diarista' })).toEqual([]);
    expect(await availableSlots('prov-1', '2030-01-15', 60)).toEqual([]);
  });

  it('refuses an empty period before calling the database', async () => {
    const at = new Date('2030-01-15T12:00:00Z');
    await expect(bookDirect({ clientId: 'c', providerId: 'p', serviceId: 's', period: { start: at, end: at } })).rejects.toMatchObject({ code: 'invalid_input' });
    expect(fake.rpcCalls).toEqual([]);
  });

  describe('an hour refused because it is taken', () => {
    const input = { clientId: 'cli-1', providerId: 'prov-1', serviceId: 'svc-1', period: { start: new Date('2030-01-15T12:00:00Z'), end: new Date('2030-01-15T13:00:00Z') } };
    const refuse = (code: string) => {
      fake.rpcs.book_direct = () => ({ data: null, error: { code: 'P0001', message: code } });
    };

    it.each(['slot_unavailable', 'booking_limit'])('%s: is the booking of this person when the first answer was lost', async code => {
      refuse(code);
      fake.tables.bookings = () => ({ data: { id: 'book-1' }, error: null });
      await expect(bookDirect(input)).resolves.toBe('book-1');
      expect(fake.tableCalls).toEqual([expect.objectContaining({
        table: 'bookings',
        op: 'select',
        filters: [
          ['eq', 'client_id', 'cli-1'], ['eq', 'provider_id', 'prov-1'], ['eq', 'service_id', 'svc-1'],
          ['eq', 'period', '[2030-01-15T12:00:00.000Z,2030-01-15T13:00:00.000Z)'], ['in', 'status', ['requested', 'accepted', 'paid']],
        ],
      })]);
    });

    it('is told when somebody else took it', async () => {
      refuse('slot_unavailable');
      fake.tables.bookings = () => ({ data: null, error: null });
      await expect(bookDirect(input)).rejects.toMatchObject({ code: 'slot_unavailable' });
    });

    it('asks nothing more after another refusal', async () => {
      refuse('not_allowed');
      await expect(bookDirect(input)).rejects.toMatchObject({ code: 'not_allowed' });
      expect(fake.tableCalls).toEqual([]);
    });
  });
});

describe('a request sent again after a lost answer', () => {
  const ID = '3f1c2b64-7a8e-4d2b-9a43-0c6f1d5e8a10';
  const input = { clientId: 'cli-1', requestId: ID, occupationSlug: 'diarista', neighborhoodId: 'nb-1', description: 'Limpar a casa toda' };
  const stored = (status: string) => {
    fake.tables.requests = call => {
      if (call.op === 'select') return { data: { id: ID, status }, error: null };
      return (call.payload as { id?: string }).id ? { data: null, error: { code: '23505', message: 'duplicate key' } } : { data: { id: 'req-2', status: 'open' }, error: null };
    };
  };
  beforeEach(() => fake.reset());

  it('is the one that exists, while it is open', async () => {
    stored('open');
    await expect(createRequest(input)).resolves.toMatchObject({ id: ID });
    expect(fake.tableCalls.filter(call => call.op === 'insert')).toHaveLength(1);
  });

  it('is the one that exists, when it was for now and somebody already accepted it', async () => {
    stored('matched');
    await expect(createRequest({ ...input, urgent: true })).resolves.toMatchObject({ id: ID, status: 'matched' });
  });

  it.each(['canceled', 'closed', 'matched'])('is a new one when that one is %s', async status => {
    stored(status);
    await expect(createRequest(input)).resolves.toMatchObject({ id: 'req-2', status: 'open' });
  });
});

describe('payments service', () => {
  beforeEach(() => fake.reset());

  it('keeps the functions error codes apart from their HTTP status', async () => {
    fake.functionsHandlers['payments-create'] = () => ({
      data: { ok: false, error: { code: 'booking_not_payable', message: 'x' } },
      error: null,
    });
    await expect(createCharge({ bookingId: 'b', method: 'pix' })).rejects.toThrow('Só atendimentos aceitos pelo profissional podem ser pagos.');
  });

  it('reads the code from the HTTP response of a failed invoke', async () => {
    const response = new Response(JSON.stringify({ ok: false, error: { code: 'provider_payment_account_missing', message: 'x' } }), { status: 409 });
    fake.functionsHandlers['payments-create'] = () => ({ data: null, error: { name: 'FunctionsHttpError', message: 'non-2xx', context: response } });
    await expect(createCharge({ bookingId: 'b', method: 'pix' })).rejects.toThrow('ainda não ativou o recebimento pelo app');
  });

  it('never sends card data: only the booking, the method and the document', async () => {
    fake.functionsHandlers['payments-create'] = () => ({ data: { ok: true, data: { payment_id: 'p' } }, error: null });
    await createCharge({ bookingId: 'b', method: 'credit_card', cpfCnpj: '529.982.247-25' });
    expect(fake.functionCalls[0].body).toEqual({ booking_id: 'b', method: 'credit_card', cpf_cnpj: '52998224725' });
  });
});

describe('reviews service', () => {
  beforeEach(() => fake.reset());

  it('checks the rating and the comment before inserting', async () => {
    await expect(createReview({ bookingId: 'b', clientId: 'c', rating: 0 })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(createReview({ bookingId: 'b', clientId: 'c', rating: 6 })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(createReview({ bookingId: 'b', clientId: 'c', rating: 4.5 })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(createReview({ bookingId: 'b', clientId: 'c', rating: 5, comment: 'x'.repeat(1001) })).rejects.toMatchObject({ code: 'invalid_input' });
    expect(fake.tableCalls).toEqual([]);
  });
});

describe('public quotes service', () => {
  beforeEach(() => fake.reset());

  it('only accepts uuid tokens', () => {
    expect(isQuoteToken('8f3c1a2e-5b7d-4e19-9c60-1d2e3f4a5b6c')).toBe(true);
    expect(isQuoteToken('1; drop table quotes')).toBe(false);
  });

  it('does not call the database for a malformed token', async () => {
    expect(await getQuoteByToken('abc')).toBeNull();
    await expect(respondQuote('abc', true)).rejects.toMatchObject({ code: 'not_found' });
    expect(fake.rpcCalls).toEqual([]);
  });

  it('says which quote was read only when it is accepted', async () => {
    const token = '8f3c1a2e-5b7d-4e19-9c60-1d2e3f4a5b6c';
    const shown = { total_cents: 15000, version: 'v-1' };
    fake.rpcs.respond_quote = args => ({ data: args?.p_accept ? 'accepted' : 'declined', error: null });
    expect(await respondQuote(token, true, shown)).toBe('accepted');
    expect(await respondQuote(token, false, shown)).toBe('declined');
    expect(fake.rpcCalls.map(c => c.args)).toEqual([
      { p_token: token, p_accept: true, p_expected_total_cents: 15000, p_version: 'v-1' },
      { p_token: token, p_accept: false, p_expected_total_cents: null, p_version: null },
    ]);
  });

  it('totals a line with a fractional quantity in cents', () => {
    expect(lineTotalCents({ description: 'x', quantity: 1.5, unit_price_cents: 3333 })).toBe(5000);
    // same rounding as the database (numeric): 2.675 x 100 is 267.5 -> 268, not 267 as floating point gives
    expect(lineTotalCents({ description: 'x', quantity: 2.675, unit_price_cents: 100 })).toBe(268);
  });
});
