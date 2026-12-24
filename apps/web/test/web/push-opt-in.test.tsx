import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { avisos } from '../../copy/comum/avisos';
import { asIphone, clearBrowserPush, fakeBrowserPush, PUBLIC_KEY } from '../platform/pushFakes';
import type { FakeSupabase } from './fakeSupabase';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
const settings = vi.hoisted(() => ({ devicePushEnabled: true, webPushPublicKey: '' }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, ...settings }) };
});

const { supabase } = await import('../../lib/supabase');
const { default: PushOptIn } = await import('../../components/avisos/PushOptIn');
const { default: DeviceNotices } = await import('../../components/avisos/DeviceNotices');
const fake = supabase as unknown as FakeSupabase;

const card = () => render(<PushOptIn userId="u1" moment="pedido" />);
const settle = () => new Promise(resolve => setTimeout(resolve, 20));

beforeEach(() => {
  fake.reset();
  fake.rpcs = { register_device: args => ({ data: args?.p_enable === true, error: null }) };
  Object.assign(settings, { devicePushEnabled: true, webPushPublicKey: PUBLIC_KEY });
});
afterEach(clearBrowserPush);

describe('PushOptIn', () => {
  it('asks the browser only after the tap', async () => {
    const push = fakeBrowserPush('default');
    card();
    const button = await screen.findByRole('button', { name: avisos.ligar });
    expect(push.requestPermission).not.toHaveBeenCalled();
    await userEvent.click(button);
    expect(await screen.findByRole('status')).toHaveTextContent(avisos.pronto);
    expect(push.requestPermission).toHaveBeenCalledTimes(1);
    expect(fake.rpcCalls.map(call => call.name)).toEqual(['register_device']);
  });

  it('is not there while the platform has it off or has no key', async () => {
    fakeBrowserPush('default');
    for (const off of [{ devicePushEnabled: false }, { webPushPublicKey: '' }]) {
      Object.assign(settings, { devicePushEnabled: true, webPushPublicKey: PUBLIC_KEY }, off);
      const { container } = card();
      await settle();
      expect(container).toBeEmptyDOMElement();
      cleanup();
    }
  });

  it('"Agora não" and a refusal keep it away', async () => {
    fakeBrowserPush('default');
    card();
    await userEvent.click(await screen.findByRole('button', { name: avisos.depois }));
    cleanup();
    const { container } = card();
    await settle();
    expect(container).toBeEmptyDOMElement();
    cleanup();

    localStorage.clear();
    fakeBrowserPush('default', 'denied');
    const refused = card();
    await userEvent.click(await screen.findByRole('button', { name: avisos.ligar }));
    await waitFor(() => expect(refused.container).toBeEmptyDOMElement());
    expect(fake.rpcCalls).toEqual([]);
  });

  it('says when it failed and lets the person try again', async () => {
    fakeBrowserPush('default');
    fake.rpcs = { register_device: () => ({ data: null, error: { message: 'x', code: 'XX000' } }) };
    card();
    await userEvent.click(await screen.findByRole('button', { name: avisos.ligar }));
    expect(await screen.findByRole('alert')).toHaveTextContent(avisos.falhou);
    expect(screen.getByRole('button', { name: avisos.ligar })).toBeEnabled();
  });

  it('on an iPhone, the home screen comes first', async () => {
    asIphone();
    card();
    expect(await screen.findByText(avisos.instalar.title)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: avisos.ligar })).not.toBeInTheDocument();
  });
});

describe('DeviceNotices (Minha conta)', () => {
  it('turns on and off', async () => {
    fakeBrowserPush('default');
    render(<DeviceNotices userId="u1" />);
    await userEvent.click(await screen.findByRole('button', { name: avisos.ligar }));
    await userEvent.click(await screen.findByRole('button', { name: avisos.conta.desligar }));
    expect(await screen.findByRole('button', { name: avisos.ligar })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(avisos.conta.desligado);
    expect(fake.rpcCalls.map(call => call.args?.p_enable)).toEqual([true, false]);
  });

  it('explains how to undo a refusal, and a browser without support', async () => {
    fakeBrowserPush('denied');
    render(<DeviceNotices userId="u1" />);
    expect(await screen.findByText(new RegExp(avisos.conta.bloqueado))).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    cleanup();
    clearBrowserPush();
    render(<DeviceNotices userId="u1" />);
    expect(await screen.findByText(avisos.conta.semSuporte)).toBeInTheDocument();
  });
});
