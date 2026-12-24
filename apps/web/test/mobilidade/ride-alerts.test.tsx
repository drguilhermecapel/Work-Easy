import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => ({
  addListener: vi.fn(),
  register: vi.fn(),
  requestPermissions: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
  registerPlugin: () => ({}),
}));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: push }));
vi.mock('../../services/client', () => ({ db: () => ({ rpc: push.rpc }) }));
import { enableRideAlerts } from '../../platform/rideSignals';
import { DriverAlerts } from '../../components/mobility/DriverSignals';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const handle = () => ({ remove: vi.fn().mockResolvedValue(undefined) });
const ok = { data: true, error: null };
function registration(index = 0): (result: { value: string }) => Promise<void> {
  return push.addListener.mock.calls.filter(([name]) => name === 'registration')[index][1];
}
function deviceWrites() {
  return push.rpc.mock.calls.filter(([name]) => name === 'ride_device')
    .map(([, args]) => [args.p_token, args.p_enable]);
}

describe('ciclo dos alertas de oferta do motorista', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('VITE_NATIVE_PUSH', '1');
    push.rpc.mockResolvedValue(ok);
    push.requestPermissions.mockResolvedValue({ receive: 'granted' });
    push.addListener.mockImplementation(async () => handle());
    push.register.mockResolvedValue(undefined);
  });

  it('remove o primeiro listener se o segundo falhar e permite tentar novamente', async () => {
    const first = handle();
    const status = vi.fn();
    push.addListener.mockResolvedValueOnce(first).mockRejectedValueOnce(new Error('listener indisponível'));
    await expect(enableRideAlerts(new AbortController().signal, status)).rejects.toThrow('listener indisponível');
    expect(first.remove).toHaveBeenCalledTimes(1);
    expect(push.register).not.toHaveBeenCalled();
    await registration()({ value: 'antigo' });
    expect(deviceWrites()).toEqual([]);
    expect(status).not.toHaveBeenCalled();

    const retry = new AbortController();
    await enableRideAlerts(retry.signal, status);
    await registration(1)({ value: 'novo' });
    expect(status).toHaveBeenLastCalledWith('Alertas ativos neste aparelho durante o turno.');
    retry.abort();
    await vi.waitFor(() => expect(deviceWrites()).toEqual([['novo', true], ['novo', false]]));
  });

  it('remove um listener que chega depois da desativação sem iniciar o registro nativo', async () => {
    const first = handle();
    const late = handle();
    const gate = deferred<typeof late>();
    const abort = new AbortController();
    push.addListener.mockResolvedValueOnce(first).mockReturnValueOnce(gate.promise);
    const enabling = enableRideAlerts(abort.signal, vi.fn());
    await vi.waitFor(() => expect(push.addListener).toHaveBeenCalledTimes(2));
    abort.abort();
    expect(first.remove).toHaveBeenCalledTimes(1);
    gate.resolve(late);
    await enabling;
    expect(first.remove).toHaveBeenCalledTimes(1);
    expect(late.remove).toHaveBeenCalledTimes(1);
    expect(push.register).not.toHaveBeenCalled();
  });

  it('descarta o token retido entregue na instalação e aceita o emitido dentro de register()', async () => {
    push.addListener.mockImplementationOnce(async (_name, callback) => {
      callback({ value: 'retido' });
      return handle();
    });
    push.register.mockImplementationOnce(() => registration()({ value: 'atual' }));
    const off = new AbortController();
    const status = vi.fn();
    await enableRideAlerts(off.signal, status);
    expect(deviceWrites()).toEqual([['atual', true]]);
    expect(status).toHaveBeenCalledTimes(1);
    off.abort();
    await vi.waitFor(() => expect(deviceWrites()).toEqual([['atual', true], ['atual', false]]));
  });

  it('volta a oferecer ativação após o erro nativo e ignora o token tardio da tentativa encerrada', async () => {
    const first = handle();
    const second = handle();
    push.addListener.mockResolvedValueOnce(first).mockImplementationOnce(async (_name, callback) => {
      callback(); // Android can replay a previous event before register() is called.
      return second;
    });
    render(<DriverAlerts />);
    fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas de ofertas' }));
    await vi.waitFor(() => expect(push.register).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Desativar alertas de ofertas' })).toBeInTheDocument();
    const onError = push.addListener.mock.calls[1][1];
    act(() => onError());
    expect(screen.getByRole('status')).toHaveTextContent('Falha ao registrar');
    expect(first.remove).toHaveBeenCalledTimes(1);
    expect(second.remove).toHaveBeenCalledTimes(1);
    await registration()({ value: 'tardio' });
    expect(deviceWrites()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas de ofertas' }));
    await vi.waitFor(() => expect(push.register).toHaveBeenCalledTimes(2));
    await act(async () => { await registration(1)({ value: 'novo' }); });
    expect(screen.getByRole('status')).toHaveTextContent('Alertas ativos');
    fireEvent.click(screen.getByRole('button', { name: 'Desativar alertas de ofertas' }));
    await vi.waitFor(() => expect(deviceWrites()).toEqual([['novo', true], ['novo', false]]));
  });

  it('revoga um token em trânsito quando o registro nativo falha, mesmo após perder a resposta do servidor', async () => {
    const native = deferred<void>();
    const remote = deferred<typeof ok>();
    const first = handle();
    const second = handle();
    const status = vi.fn();
    push.addListener.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    push.register.mockReturnValueOnce(native.promise);
    push.rpc.mockResolvedValueOnce(ok).mockReturnValueOnce(remote.promise);
    const enabling = enableRideAlerts(new AbortController().signal, status);
    await vi.waitFor(() => expect(push.register).toHaveBeenCalled());
    const registering = registration()({ value: 'pendente' });
    await vi.waitFor(() => expect(deviceWrites()).toEqual([['pendente', true]]));
    native.reject(new Error('registro interrompido'));
    await expect(enabling).rejects.toThrow('registro interrompido');
    remote.reject(new Error('resposta perdida'));
    await registering;
    await vi.waitFor(() => expect(deviceWrites()).toEqual([['pendente', true], ['pendente', false]]));
    expect(first.remove).toHaveBeenCalledTimes(1);
    expect(second.remove).toHaveBeenCalledTimes(1);
    expect(status).not.toHaveBeenCalled();
  });

  it('termina a revogação antes de registrar novamente o mesmo token', async () => {
    const revoked = deferred<typeof ok>();
    push.rpc.mockImplementation(async (_name, args) => args?.p_enable === false ? revoked.promise : ok);
    const off = new AbortController();
    await enableRideAlerts(off.signal, vi.fn());
    await registration()({ value: 'mesmo' });
    off.abort();
    const on = new AbortController();
    await enableRideAlerts(on.signal, vi.fn());
    const again = registration(1)({ value: 'mesmo' });
    expect(deviceWrites()).toEqual([['mesmo', true], ['mesmo', false]]);
    revoked.resolve(ok);
    await again;
    expect(deviceWrites()).toEqual([['mesmo', true], ['mesmo', false], ['mesmo', true]]);
    on.abort();
    await vi.waitFor(() => expect(deviceWrites()).toHaveLength(4));
  });

  it('respeita a ordem da rotação e conserva o token anterior quando o novo cadastro falha', async () => {
    const remote = deferred<typeof ok>();
    push.rpc.mockResolvedValueOnce(ok).mockReturnValueOnce(remote.promise)
      .mockResolvedValueOnce({ data: null, error: new Error('cadastro recusado') });
    const status = vi.fn();
    const off = new AbortController();
    await enableRideAlerts(off.signal, status);
    const first = registration()({ value: 'primeiro' });
    const second = registration()({ value: 'segundo' });
    await vi.waitFor(() => expect(deviceWrites()).toEqual([['primeiro', true]]));
    remote.resolve(ok);
    await Promise.all([first, second]);
    expect(status).toHaveBeenLastCalledWith('Não foi possível registrar o aparelho.');
    off.abort();
    await vi.waitFor(() => expect(deviceWrites()).toEqual([
      ['primeiro', true], ['segundo', true], ['primeiro', false], ['segundo', false],
    ]));
  });
});
