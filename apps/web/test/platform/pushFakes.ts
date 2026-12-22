import { vi, type Mock } from 'vitest';

// The parts of the browser that Web Push uses, played by the test (FD-10).

export const PUBLIC_KEY = `B${'A'.repeat(86)}`;

export interface FakePush {
  subscription: PushSubscription | null;
  subscribe: Mock<(options: { applicationServerKey: Uint8Array }) => Promise<PushSubscription>>;
  unsubscribe: ReturnType<typeof vi.fn>;
  requestPermission: ReturnType<typeof vi.fn>;
}

export const fakeBrowserPush = (permission: NotificationPermission, answer: NotificationPermission = 'granted'): FakePush => {
  const fake = { subscription: null } as FakePush;
  let count = 0;
  fake.unsubscribe = vi.fn(async () => {
    fake.subscription = null;
    return true;
  });
  fake.subscribe = vi.fn(async (options: { applicationServerKey: Uint8Array }) => {
    count += 1;
    const endpoint = `https://fcm.googleapis.com/fcm/send/${count}`;
    fake.subscription = {
      endpoint,
      options: { applicationServerKey: options.applicationServerKey.slice().buffer, userVisibleOnly: true },
      toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
      unsubscribe: fake.unsubscribe,
    } as unknown as PushSubscription;
    return fake.subscription;
  });
  const registration = { pushManager: { getSubscription: async () => fake.subscription, subscribe: fake.subscribe } };
  const notification = { permission } as { permission: NotificationPermission; requestPermission: unknown };
  fake.requestPermission = vi.fn(async () => (notification.permission = answer));
  notification.requestPermission = fake.requestPermission;
  vi.stubGlobal('Notification', notification);
  vi.stubGlobal('PushManager', function PushManager() {});
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { ready: Promise.resolve(registration), getRegistration: async () => registration },
    configurable: true,
  });
  return fake;
};

export const clearBrowserPush = (): void => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  localStorage.clear();
};

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
export const asIphone = () => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
