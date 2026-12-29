import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresenceState } from '../../platform/presenceStore';

const phone = vi.hoisted(() => ({ native: true, start: vi.fn(), stop: vi.fn(), resume: vi.fn(), read: vi.fn(), state: null as unknown }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => phone.native } }));
vi.mock('../../platform/driverPresence', () => ({
  startPresence: phone.start, stopPresence: phone.stop, resumePresence: phone.resume,
}));
vi.mock('../../platform/presenceStore', () => ({ usePresence: () => phone.state }));
vi.mock('../../services/driverPresence', () => ({ readDriverPresence: phone.read }));
import DriverOnline from '../../components/mobility/DriverOnline';

const state = (more: Partial<PresenceState> = {}): PresenceState =>
  ({ status: 'offline', problem: null, notice: null, until: null, alerts: false, offer: null, pushed: 0, ...more });
const onChange = vi.fn();
const screenOf = () => <DriverOnline userId="driver-1" onChange={onChange}><button type="button">Botão antigo</button></DriverOnline>;
async function open(server: Record<string, unknown> | null) {
  phone.read.mockResolvedValue(server);
  const view = render(screenOf());
  await act(async () => {});
  return view;
}

describe('botão Ficar online', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    phone.native = true;
    phone.state = state();
    phone.stop.mockResolvedValue(undefined);
  });

  it('na primeira vez lê e aceita antes; o GPS só é pedido depois', async () => {
    await open({ available: true, consented: false, online: false, shift_until: null });
    fireEvent.click(screen.getByRole('button', { name: 'Ficar online' }));
    expect(phone.start).not.toHaveBeenCalled();
    expect(screen.getByText(/tela bloqueada ou com outro aplicativo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Agora não' }));
    expect(phone.start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ficar online' }));
    fireEvent.click(screen.getByRole('button', { name: 'Concordo e quero ficar online' }));
    expect(phone.start).toHaveBeenCalledWith('driver-1', true);
  });

  it('depois disso é um toque, e a autorização pode ser retirada', async () => {
    await open({ available: true, consented: true, online: false, shift_until: null });
    expect(phone.resume).toHaveBeenCalledWith('driver-1');
    fireEvent.click(screen.getByRole('button', { name: 'Ficar online' }));
    expect(phone.start).toHaveBeenCalledWith('driver-1', false);
    fireEvent.click(screen.getByRole('button', { name: 'Retirar a autorização de localização' }));
    expect(phone.stop).toHaveBeenCalledWith(true);
    await act(async () => {});
  });

  it('online: diz até quando, o que fazer com a tela e o que está errado', async () => {
    phone.state = state({ status: 'online', until: '2026-12-23T03:00:00Z', notice: 'gps' });
    const view = await open({ available: true, consented: true, online: true, shift_until: null });
    expect(screen.getByRole('status')).toHaveTextContent(/Você está online.*GPS fraco/);
    expect(screen.getByText('Você recebe corridas até 00:00.')).toBeInTheDocument();
    expect(screen.getByText(/ainda não está ligado/)).toBeInTheDocument();
    phone.state = state({ status: 'online', offer: 'leg-1' });
    view.rerender(screenOf());
    expect(onChange).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Ficar offline' }));
    expect(phone.stop).toHaveBeenCalledWith();
  });

  it('no site explica que é pelo aplicativo e mantém o botão antigo', async () => {
    phone.native = false;
    await open({ available: true, consented: false, online: false, shift_until: null });
    expect(screen.getByText(/use o aplicativo do WorkEasy no celular/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Botão antigo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ficar online' })).toBeNull();
    expect(phone.resume).not.toHaveBeenCalled();
  });

  it('com a localização desligada no servidor nada muda', async () => {
    await open({ available: false, consented: false, online: false, shift_until: null });
    expect(screen.getByRole('button', { name: 'Botão antigo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ficar online' })).toBeNull();
  });
});
