import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeSupabase } from './fakeSupabase';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { refreshPublicSettings } = await import('../../config/features');
const { attemptId, currentSurface, logSearchMiss, trackStep } = await import('../../lib/journey');
const fake = supabase as unknown as FakeSupabase;

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

const withSwitch = (on: boolean) => {
  fake.tables.platform_settings = () => ({ data: [{ key: 'journey_tracking_enabled', value: on }], error: null });
};

describe('trackStep (FD-01)', () => {
  beforeEach(() => {
    fake.reset();
    refreshPublicSettings();
    sessionStorage.clear();
  });

  it('sends nothing while the switch is off', async () => {
    withSwitch(false);
    trackStep('pedido', 'jornada', 'start', { hasAccount: false });
    await settle();
    expect(fake.rpcCalls).toEqual([]);
  });

  it('sends the step without any personal data when the switch is on', async () => {
    withSwitch(true);
    trackStep('corrida', 'preco', 'done', { hasAccount: true, uiVersion: 'nova' });
    await settle();
    expect(fake.rpcCalls).toHaveLength(1);
    const { name, args } = fake.rpcCalls[0];
    expect(name).toBe('track_journey_step');
    expect(Object.keys(args ?? {}).sort()).toEqual(
      ['p_attempt', 'p_has_account', 'p_journey', 'p_phase', 'p_step', 'p_surface', 'p_ui_version'].sort(),
    );
    expect(args).toMatchObject({ p_journey: 'corrida', p_step: 'preco', p_phase: 'done', p_has_account: true, p_ui_version: 'nova', p_surface: 'web' });
  });

  it('never throws when the server fails', async () => {
    withSwitch(true);
    fake.rpcs.track_journey_step = () => ({ data: null, error: { message: 'boom' } });
    expect(() => trackStep('entrar', 'jornada', 'start', { hasAccount: false })).not.toThrow();
    await settle();
    fake.tables.platform_settings = () => ({ data: null, error: { message: 'down' } });
    refreshPublicSettings();
    expect(() => trackStep('entrar', 'jornada', 'start', { hasAccount: false })).not.toThrow();
    await settle();
  });

  it('keeps one attempt per journey in a visit and starts a new one after the journey ends', async () => {
    withSwitch(true);
    const first = attemptId('pedido');
    expect(attemptId('pedido')).toBe(first);
    expect(attemptId('cadastro')).not.toBe(first);
    trackStep('pedido', 'jornada', 'done', { hasAccount: true });
    await settle();
    expect(fake.rpcCalls[0].args?.p_attempt).toBe(first);
    expect(attemptId('pedido')).not.toBe(first);
  });

  it('tells the surface apart', () => {
    expect(currentSurface()).toBe('web');
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
    expect(currentSurface()).toBe('ios');
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android' };
    expect(currentSurface()).toBe('android');
    delete (globalThis as { Capacitor?: unknown }).Capacitor;
  });
});

describe('logSearchMiss (SC-14)', () => {
  const withLog = (on: boolean) => {
    fake.tables.platform_settings = () => ({ data: [{ key: 'search_miss_log_enabled', value: on }], error: null });
  };
  beforeEach(() => {
    fake.reset();
    refreshPublicSettings();
  });

  it('sends nothing while the switch is off', async () => {
    withLog(false);
    logSearchMiss('domador de unicórnio');
    await settle();
    expect(fake.rpcCalls).toEqual([]);
  });

  it('sends only the words, without digits, up to 60 characters', async () => {
    withLog(true);
    logSearchMiss('  domador   11987654321 de unicórnio ');
    logSearchMiss('x'.repeat(90));
    await settle();
    expect(fake.rpcCalls).toEqual([
      { name: 'log_search_miss', args: { p_term: 'domador de unicórnio' } },
      { name: 'log_search_miss', args: { p_term: 'x'.repeat(60) } },
    ]);
  });

  it('never sends an e-mail or a term that is only a number', async () => {
    withLog(true);
    logSearchMiss('pessoa@example.com');
    logSearchMiss('12345');
    await settle();
    expect(fake.rpcCalls).toEqual([]);
  });
});
