// @vitest-environment node
// FD-10: public/push-sw.js, the part of the service worker that shows a notice and opens its screen. The file runs
// here as the worker loads it: as a plain script, with a `self` made by the test.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NOTIFICATION_ROUTES } from '../../supabase/functions/_shared/notifications.ts';

const source = readFileSync(join(process.cwd(), 'public', 'push-sw.js'), 'utf8');
const ORIGIN = 'https://workeasy.example';
const REQUEST = '/pedidos/8f3c2a10-1111-4111-8111-111111111111';

const load = (windows: string[] = []) => {
  const handlers: Record<string, (event: unknown) => void> = {};
  const showNotification = vi.fn(async () => undefined);
  const openWindow = vi.fn(async () => null);
  const clients = windows.map(url => ({ url, focus: vi.fn(async () => undefined), navigate: vi.fn() }));
  const self = {
    addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
    registration: { showNotification },
    location: { origin: ORIGIN },
    clients: { matchAll: async () => clients, openWindow },
  };
  const routes = new Function('self', `${source}\nreturn ROUTES;`)(self) as RegExp[];
  const fire = async (type: string, event: object) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers[type]({ ...event, waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  };
  const push = (data: unknown) => fire('push', { data: data === undefined ? null : { json: () => (typeof data === 'string' ? JSON.parse(data) : data) } });
  const click = async (route: unknown) => {
    const close = vi.fn();
    await fire('notificationclick', { notification: { close, data: { route } } });
    expect(close).toHaveBeenCalled();
  };
  return { routes, push, click, showNotification, openWindow, clients };
};

describe('push-sw.js', () => {
  it('opens the same closed list of screens as the server', () => {
    expect(load().routes.map(String)).toEqual(NOTIFICATION_ROUTES.map(String));
  });

  it('shows the notice with its screen', async () => {
    const worker = load();
    await worker.push({ title: 'Chegou uma resposta ao seu pedido', body: 'Toque', tag: 'n1', route: REQUEST });
    expect(worker.showNotification).toHaveBeenCalledWith('Chegou uma resposta ao seu pedido', expect.objectContaining({
      body: 'Toque', tag: 'n1', data: { route: REQUEST },
    }));
  });

  it('always shows something, as browsers demand, and never keeps a screen outside the list', async () => {
    for (const message of [undefined, 'not json', { title: 3, route: 'https://evil.example/' }, { route: `${REQUEST}/../../admin` }]) {
      const worker = load();
      await worker.push(message);
      expect(worker.showNotification).toHaveBeenCalledWith('WorkEasy', expect.objectContaining({ data: { route: '/' } }));
    }
  });

  it('one tap opens the screen', async () => {
    const worker = load();
    await worker.click(REQUEST);
    expect(worker.openWindow).toHaveBeenCalledWith(ORIGIN + REQUEST);
    await worker.click('javascript:alert(1)');
    expect(worker.openWindow).toHaveBeenLastCalledWith(`${ORIGIN}/`);
  });

  it('brings the screen to the front when it is open, and never changes another one', async () => {
    const worker = load([`${ORIGIN}/pedido`, ORIGIN + REQUEST]);
    await worker.click(REQUEST);
    expect(worker.clients[1].focus).toHaveBeenCalled();
    expect(worker.openWindow).not.toHaveBeenCalled();
    const other = load([`${ORIGIN}/pedido`]);
    await other.click(REQUEST);
    expect(other.openWindow).toHaveBeenCalledWith(ORIGIN + REQUEST);
    expect(other.clients[0].navigate).not.toHaveBeenCalled();
    expect(other.clients[0].focus).not.toHaveBeenCalled();
  });
});
