import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { FakeSupabase } from './fakeSupabase';
import type { InboxTopic } from '../../lib/liveInbox';

// Plan FD-07: the waiting screens reread when the person's inbox rings, and on their own when it cannot.
const state = vi.hoisted(() => ({ on: true }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, liveUpdatesEnabled: state.on }) };
});

const { supabase } = await import('../../lib/supabase');
const { useLiveReload } = await import('../../lib/useLiveReload');
await import('../../lib/liveInbox');
const fake = supabase as unknown as FakeSupabase;

const Screen: React.FC<{ topics: InboxTopic[]; reload: () => void; userId?: string; enabled?: boolean }> = ({
  topics,
  reload,
  userId = 'u1',
  enabled,
}) => {
  useLiveReload(topics, reload, { userId, enabled });
  return null;
};

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Lets the switch be read and the inbox module arrive. */
const settle = async () => {
  await pass(0);
  // The import resolves in real time, which setImmediate (not faked) lets go by
  await act(async () => {
    for (let i = 0; i < 20; i += 1) await new Promise(done => setImmediate(done));
  });
  await pass(0);
};
const channel = () => fake.channels[fake.channels.length - 1];
const ready = () => act(async () => channel().emit('system', { extension: 'postgres_changes', status: 'ok' }));
const ring = (topic: string) => act(async () => channel().emit('postgres_changes', { new: { user_id: 'u1', topic, revision: 2 } }));
const setVisibility = (value: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  state.on = true;
});
afterEach(async () => {
  // The channel lingers for a few seconds after the last screen leaves
  cleanup();
  await vi.advanceTimersByTimeAsync(10_000);
  setVisibility('visible');
  fake.channels = [];
  vi.useRealTimers();
});

describe('useLiveReload', () => {
  it('many screens share one channel, filtered by the person, and each hears only its topics', async () => {
    const a = vi.fn();
    const b = vi.fn();
    render(
      <>
        <Screen topics={['requests', 'proposals']} reload={a} />
        <Screen topics={['bookings']} reload={b} />
      </>,
    );
    await settle();
    expect(fake.channels).toHaveLength(1);
    expect(channel().filters).toEqual([{ event: '*', schema: 'public', table: 'user_inbox', filter: 'user_id=eq.u1' }]);
    await ready();
    await pass(300);
    a.mockClear();
    b.mockClear();
    await ring('proposals');
    await ring('requests');
    await ring('proposals');
    expect(a).not.toHaveBeenCalled();
    await pass(250);
    // Three rings together make one read
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
  });

  it('rereads once when the channel gets ready, for what changed meanwhile', async () => {
    const reload = vi.fn();
    render(<Screen topics={['requests']} reload={reload} />);
    await settle();
    expect(reload).not.toHaveBeenCalled();
    await ready();
    await pass(250);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('asks on its own at most every 20 s without the channel, and once a minute with it', async () => {
    const reload = vi.fn();
    render(<Screen topics={['requests']} reload={reload} />);
    await settle();
    await pass(6 * 60_000);
    reload.mockClear();
    await pass(20_000);
    expect(reload).toHaveBeenCalledTimes(1);

    await ready();
    await pass(300);
    reload.mockClear();
    await pass(59_000);
    expect(reload).not.toHaveBeenCalled();
    await pass(1_000);
    expect(reload).toHaveBeenCalledTimes(1);

    await act(async () => channel().status('CHANNEL_ERROR'));
    reload.mockClear();
    await pass(10_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps quiet in a hidden tab and rereads when it is shown or the network is back', async () => {
    const reload = vi.fn();
    render(<Screen topics={['requests']} reload={reload} />);
    await settle();
    await ready();
    await pass(300);
    act(() => setVisibility('hidden'));
    reload.mockClear();
    await ring('requests');
    await pass(120_000);
    expect(reload).not.toHaveBeenCalled();
    act(() => setVisibility('visible'));
    expect(reload).toHaveBeenCalledTimes(1);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('while the person types, the change waits and is applied afterwards', async () => {
    const reload = vi.fn();
    const view = render(<Screen topics={['requests']} reload={reload} enabled={false} />);
    await settle();
    await ready();
    await ring('requests');
    await pass(120_000);
    expect(reload).not.toHaveBeenCalled();
    view.rerender(<Screen topics={['requests']} reload={reload} enabled />);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps the channel from one screen to the next, and closes it on leaving or signing out', async () => {
    const first = render(<Screen topics={['requests']} reload={vi.fn()} />);
    await settle();
    first.unmount();
    await pass(2_000);
    const second = render(<Screen topics={['bookings']} reload={vi.fn()} />);
    await settle();
    await pass(6_000);
    expect(fake.channels).toHaveLength(1);
    expect(channel().open).toBe(true);
    second.unmount();
    await pass(5_000);
    expect(channel().open).toBe(false);

    render(<Screen topics={['requests']} reload={vi.fn()} />);
    await settle();
    expect(channel().open).toBe(true);
    await act(async () => void (await fake.auth.signOut()));
    expect(channel().open).toBe(false);
  });

  it('another account gets a channel of its own and the old one is closed', async () => {
    const view = render(<Screen topics={['requests']} reload={vi.fn()} />);
    await settle();
    view.rerender(<Screen topics={['requests']} reload={vi.fn()} userId="u2" />);
    await settle();
    expect(fake.channels.map(item => [item.name, item.open])).toEqual([['inbox:u1', false], ['inbox:u2', true]]);
  });

  it('with the switch off opens nothing and rereads as before', async () => {
    state.on = false;
    const reload = vi.fn();
    render(<Screen topics={['requests']} reload={reload} />);
    await pass(10_000);
    expect(fake.channels).toHaveLength(0);
    expect(reload).toHaveBeenCalledTimes(1);
    await pass(5 * 60_000);
    reload.mockClear();
    await pass(30_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
