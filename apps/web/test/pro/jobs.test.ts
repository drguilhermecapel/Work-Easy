import { describe, expect, it } from 'vitest';
import { isDue, isNear, isOpen, jobWhen, mainJob } from '../../components/pro/jobs';
import { canReceive } from '../../components/pro/receivingAccount';
import type { BookingStatus } from '../../services/bookings';

// Which jobs stay on the list of who works, how their day is said, and which one has the main button.

const period = (start: string, end: string) => ({ start: new Date(start), end: new Date(end) });
/** Monday, 21/12/2026. São Paulo is three hours behind UTC. */
const TODAY = '2026-12-21';
const at = (day: string, from = 14, to = 16) => period(`${day}T${from + 3}:00:00Z`, `${day}T${to + 3}:00:00Z`);

describe('when a job is', () => {
  it.each([
    ['today', at(TODAY), 'Hoje, 14:00 às 16:00'],
    ['tomorrow', at('2026-12-22'), 'Amanhã, 14:00 às 16:00'],
    ['in the next weeks', at('2026-12-29'), 'Terça, 29/12, 14:00 às 16:00'],
    ['so far that the year matters', at('2027-03-30'), '30/03/2027, 14:00 às 16:00'],
    ['of another day that already went by', at('2026-12-20'), '20/12/2026, 14:00 às 16:00'],
    ['today until midnight', period('2026-12-21T23:00:00Z', '2026-12-22T03:00:00Z'), 'Hoje, 20:00 às 00:00'],
    ['from one day to the next', period('2026-12-22T01:00:00Z', '2026-12-22T09:00:00Z'), '21/12/2026, 22:00 até 22/12/2026, 06:00'],
  ])('%s', (_name, when, text) => {
    expect(jobWhen(when, TODAY)).toBe(text);
  });

  it('reads the address of today, of tomorrow and of what is late, and not of the next weeks', () => {
    expect([at(TODAY), at('2026-12-22'), at('2026-12-01'), at('2026-12-23')].map(when => isNear(when, TODAY))).toEqual([true, true, true, false]);
    expect([at(TODAY), at('2026-12-22'), at('2026-12-01')].map(when => isDue(when, TODAY))).toEqual([true, false, true]);
  });
});

describe('what stays on the list', () => {
  const open = (status: BookingStatus, now: string, today = TODAY) => isOpen({ status, period: at(TODAY) }, Date.parse(now), today);

  it('keeps a paid or started job until somebody taps it, even days later', () => {
    for (const status of ['paid', 'in_progress'] as const) expect(open(status, '2026-12-28T12:00:00Z', '2026-12-28')).toBe(true);
  });

  it('keeps an accepted job, with its address and its phone, until the day is over', () => {
    // 23:30 in São Paulo, seven hours after its end
    expect(open('accepted', '2026-12-22T02:30:00Z')).toBe(true);
    expect(open('accepted', '2026-12-22T03:30:00Z', '2026-12-22')).toBe(false);
  });

  it('drops a request nobody answered as soon as its hour went by', () => {
    expect(open('requested', '2026-12-21T18:59:00Z')).toBe(true);
    expect(open('requested', '2026-12-21T19:01:00Z')).toBe(false);
  });

  it('never lists what ended', () => {
    for (const status of ['canceled', 'completed', 'released'] as const) expect(open(status, '2026-12-01T12:00:00Z', '2026-12-01')).toBe(false);
  });
});

describe('the main button', () => {
  const job = (id: string, status: BookingStatus, day = TODAY) => ({ id, status, period: at(day) });

  it('goes to who waits for an answer, then to what is going on, then to the job of today', () => {
    const jobs = [job('hoje', 'paid'), job('andamento', 'in_progress', '2026-12-20'), job('pedido', 'requested', '2026-12-30')];
    expect(mainJob(jobs, TODAY)).toBe('pedido');
    expect(mainJob(jobs.slice(0, 2), TODAY)).toBe('andamento');
    expect(mainJob(jobs.slice(0, 1), TODAY)).toBe('hoje');
  });

  it('goes to none when there is nothing to do today', () => {
    expect(mainJob([job('amanha', 'paid', '2026-12-22')], TODAY)).toBeUndefined();
    expect(mainJob([], TODAY)).toBeUndefined();
  });
});

describe('receiving account', () => {
  it('lets the client pay as soon as it exists, and not while it is being created', () => {
    expect(canReceive(null)).toBe(false);
    expect(canReceive({ status: 'creating' })).toBe(false);
    // The wallet exists in all of these, and it is all that payments-create asks for
    for (const status of ['active', 'key_not_stored', 'key_not_returned']) expect(canReceive({ status })).toBe(true);
  });
});
