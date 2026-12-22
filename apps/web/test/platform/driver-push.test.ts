import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => ({ addListener: vi.fn() }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: push }));
import { listenDriverPush } from '../../platform/driverPush';
import { presenceState } from '../../platform/presenceStore';

const LEG = '11111111-2222-4333-8444-555555555555';
const arrive = (data: unknown) => push.addListener.mock.calls.find(([name]) => name === 'pushNotificationReceived')![1]({ data });
const tap = (data: unknown) => push.addListener.mock.calls.find(([name]) => name === 'pushNotificationActionPerformed')![1]({ notification: { data } });

describe('avisos do motorista no aparelho (DM-05)', () => {
  beforeEach(async () => {
    push.addListener.mockReset().mockResolvedValue({ remove: vi.fn() });
    window.location.hash = '#/conta';
    await listenDriverPush();
  });

  it('o toque abre a oferta, a corrida cancelada ou a mudança', () => {
    const before = presenceState().pushed;
    tap({ kind: 'offer', leg: LEG });
    expect(window.location.hash).toBe('#/motorista?oferta=' + LEG);
    tap({ kind: 'cancelled', leg: LEG });
    expect(window.location.hash).toBe('#/motorista?corrida=' + LEG);
    window.location.hash = '#/conta';
    tap({ kind: 'change', leg: LEG });
    expect(window.location.hash).toBe('#/motorista?corrida=' + LEG);
    expect(presenceState().pushed).toBe(before + 3);
  });

  it('com o aplicativo aberto, a tela do motorista vem sozinha e só relê se já estava nela', () => {
    arrive({ kind: 'offer', leg: LEG });
    expect(window.location.hash).toBe('#/motorista');
    window.location.hash = '#/corridas/motorista';
    const before = presenceState().pushed;
    arrive({ kind: 'cancelled', leg: LEG });
    expect(window.location.hash).toBe('#/corridas/motorista');
    expect(presenceState().pushed).toBe(before + 1);
  });

  it.each([[{ kind: 'offer', leg: '../conta' }], [{ kind: 'outro', leg: LEG }], [{ leg: LEG }], [undefined]])('ignora o que não é dele: %j', data => {
    const before = presenceState().pushed;
    arrive(data);
    tap(data);
    expect(window.location.hash).toBe('#/conta');
    expect(presenceState().pushed).toBe(before);
  });
});
