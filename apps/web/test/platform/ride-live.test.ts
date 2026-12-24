import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeSupabase } from '../web/fakeSupabase';

// Plan DM-06: the channel of a ride, and the reads that take its place.
const ref = vi.hoisted(() => ({ fake: null as unknown as FakeSupabase }));
vi.mock('../../lib/supabase', async () => {
  ref.fake = (await import('../web/fakeSupabase')).createFakeSupabase();
  return { supabase: ref.fake, backendEnabled: true };
});
const { useRideLive, RIDE_FALLBACK_MS, RIDE_SAFETY_MS } = await import('../../lib/useRideLive');
const { parseRideLiveEvent } = await import('../../platform/rideLive');
await import('../../services/rideLiveSupabase');

const at = (second: number) => new Date(Date.UTC(2026, 11, 23, 12, 0, second)).toISOString();
let answer: Record<string, unknown>;
let failing = false;
const reads = () => ref.fake.rpcCalls.filter(call => call.name === 'ride_progress').length;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const channel = () => ref.fake.channels[ref.fake.channels.length - 1];
const send = (event: string, payload: object) => act(async () => { channel().emit('broadcast', { type: 'broadcast', event, payload }); });
const status = (value: string) => act(async () => { channel().status(value); });
const open = async (leg = 'leg-1') => {
  const view = renderHook(({ id }) => useRideLive(id), { initialProps: { id: leg } });
  await pass(0);
  await act(async () => { await vi.dynamicImportSettled(); });
  return view;
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(at(0)) });
  ref.fake.reset();
  failing = false;
  answer = { status: 'arriving', eta: null, position: null, simulation: false, topic: 'ride:leg-1:aa' };
  ref.fake.rpcs.ride_progress = () => failing ? { data: null, error: { message: 'offline' } } : { data: answer, error: null };
});
afterEach(() => { vi.useRealTimers(); });

describe('useRideLive', () => {
  it('joins the private channel named by the server and shows each position as it comes', async () => {
    const { result } = await open();
    expect(channel()).toMatchObject({ name: 'ride:leg-1:aa', private: true, open: true });
    await status('SUBSCRIBED');
    expect(result.current.live).toBe(true);
    await send('position', { status: 'arriving', at: at(1), lat: -23.6, lng: -46.6, heading: 90, eta: at(300), forecast: at(200) });
    expect(result.current.progress).toMatchObject({ eta: at(300), forecast: at(200), position: { lat: -23.6, lng: -46.6, at: at(1), heading: 90 } });
    await send('position', { status: 'arriving', at: at(0), lat: -20, lng: -40 });
    expect(result.current.progress?.position?.lat).toBe(-23.6);
  });

  it('a change of state shows at once and is confirmed by a read', async () => {
    const { result } = await open();
    await status('SUBSCRIBED');
    const before = reads();
    answer = { ...answer, status: 'boarded' };
    await send('state', { status: 'boarded' });
    expect(result.current.progress?.status).toBe('boarded');
    expect(reads()).toBe(before + 1);
  });

  it('while the channel is down asks every 5 seconds, and slows down when it comes back', async () => {
    await open();
    const start = reads();
    await pass(RIDE_FALLBACK_MS * 2);
    expect(reads()).toBe(start + 2);
    await status('SUBSCRIBED');
    const joined = reads();
    expect(joined).toBe(start + 3); // what changed meanwhile
    await pass(RIDE_SAFETY_MS - 1);
    expect(reads()).toBe(joined);
    await status('CHANNEL_ERROR');
    await pass(RIDE_FALLBACK_MS);
    expect(reads()).toBe(joined + 1);
  });

  it('without a channel to join, the reads alone keep it up to date', async () => {
    answer = { ...answer, topic: null };
    const { result } = await open();
    expect(ref.fake.channels).toHaveLength(0);
    answer = { ...answer, position: { lat: -23.5, lng: -46.5, at: at(4) } };
    await pass(RIDE_FALLBACK_MS);
    expect(result.current.progress?.position?.lat).toBe(-23.5);
  });

  it('another driver means another channel', async () => {
    await open();
    await status('SUBSCRIBED');
    const first = channel();
    answer = { ...answer, status: 'requested', topic: null };
    await send('state', { status: 'requested' });
    expect(first.open).toBe(false);
    answer = { ...answer, status: 'accepted', topic: 'ride:leg-1:bb' };
    await pass(15_000);
    expect(channel()).toMatchObject({ name: 'ride:leg-1:bb', open: true });
  });

  it('leaves the channel when the ride ends or the screen closes', async () => {
    const { unmount } = await open();
    await status('SUBSCRIBED');
    answer = { ...answer, status: 'completed', topic: null };
    await send('state', { status: 'completed' });
    expect(channel().open).toBe(false);
    const after = reads();
    await pass(60_000);
    expect(reads()).toBe(after);
    unmount();

    answer = { ...answer, status: 'arriving', topic: 'ride:leg-2:aa' };
    const second = await open('leg-2');
    expect(channel().open).toBe(true);
    second.unmount();
    expect(channel().open).toBe(false);
  });

  it('a lost network keeps the last answer for 2 minutes and then says nothing could be read', async () => {
    answer = { ...answer, topic: null };
    const { result } = await open();
    failing = true;
    await pass(110_000);
    expect(result.current.progress?.status).toBe('arriving');
    await pass(20_000);
    expect(result.current).toMatchObject({ ready: true, progress: null });
    failing = false;
    await pass(RIDE_FALLBACK_MS);
    expect(result.current.progress?.status).toBe('arriving');
  });
});

describe('what comes from the channel', () => {
  it('is dropped when it is not what the database sends', () => {
    expect(parseRideLiveEvent('position', { status: 'arriving', at: at(1), lat: 'x', lng: 1 })).toBeNull();
    expect(parseRideLiveEvent('position', { status: 'arriving', at: 'ontem', lat: 1, lng: 1 })).toBeNull();
    expect(parseRideLiveEvent('position', { status: 'arriving', at: at(1), lat: 91, lng: 1 })).toBeNull();
    expect(parseRideLiveEvent('state', null)).toBeNull();
    expect(parseRideLiveEvent('outro', { status: 'arriving' })).toBeNull();
    expect(parseRideLiveEvent('state', { status: 'boarded', id: 'x' })).toEqual({ kind: 'state', status: 'boarded' });
  });
});

describe('the check of the rehearsal (scripts/check-ride-live-channel.mjs)', () => {
  it('passes only when the passenger alone hears, within 2 seconds in half of the messages', async () => {
    // @ts-expect-error plain script, without types
    const { verdict, checkRideLiveChannel } = await import('../../scripts/check-ride-live-channel.mjs');
    const quiet = { joined: false, messages: 0 };
    const good = { passenger: { joined: true, messages: 3 }, outsider: quiet, anyone: quiet, delays: [900, 1500, 4000] };
    expect(verdict(good)).toMatchObject({ passed: true, delay_p50_ms: 1500 });
    expect(verdict({ ...good, outsider: { joined: true, messages: 0 } })).toMatchObject({ passed: false, outsider_refused: false });
    expect(verdict({ ...good, anyone: { joined: true, messages: 0 } })).toMatchObject({ passed: false, public_channel_silent: true, public_access_off: false });
    expect(verdict({ ...good, delays: [] })).toMatchObject({ passed: false, delay_p50_ms: null });
    expect(await checkRideLiveChannel({})).toEqual({ passed: false, error: 'missing_environment' });
  });
});
