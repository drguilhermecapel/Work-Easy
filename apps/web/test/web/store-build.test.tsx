import { afterEach, describe, expect, it, vi } from 'vitest';
import { features } from '../../config/features';
// A build made for an app store (VITE_STORE_BUILD) sells nothing inside the app and leaves the
// care line out; VITE_LOGIN_METHODS chooses the sign-in tabs (docs/lojas/google-play.md, M04, M05, M09).

afterEach(() => vi.unstubAllEnvs());

describe('store build flags', () => {
  it('is not a store build unless the variable names a store', () => {
    for (const value of ['', 'web', 'true', 'desktop']) {
      vi.stubEnv('VITE_STORE_BUILD', value);
      expect(features.storeBuild, value).toBeNull();
      expect(features.careLineInBuild).toBe(true);
    }
  });

  it.each(['android', 'ios', ' Android '])('leaves the care line out for %s', value => {
    vi.stubEnv('VITE_STORE_BUILD', value);
    expect(features.storeBuild).toBe(value.trim().toLowerCase());
    expect(features.careLineInBuild).toBe(false);
  });

  it('leaves the AI assistants out of the iOS build only', () => {
    expect(features.aiAssistInBuild).toBe(true);
    vi.stubEnv('VITE_STORE_BUILD', 'android');
    expect(features.aiAssistInBuild).toBe(true);
    vi.stubEnv('VITE_STORE_BUILD', 'ios');
    expect(features.aiAssistInBuild).toBe(false);
  });

});

describe('sign-in methods of a build', () => {
  it('offers e-mail and phone unless the build says otherwise', () => {
    expect(features.loginMethods).toEqual(['email', 'phone']);
    vi.stubEnv('VITE_LOGIN_METHODS', 'sms, fax');
    expect(features.loginMethods).toEqual(['email', 'phone']);
  });

  it('follows the list and its order', () => {
    vi.stubEnv('VITE_LOGIN_METHODS', 'email');
    expect(features.loginMethods).toEqual(['email']);
    vi.stubEnv('VITE_LOGIN_METHODS', ' Phone , email, phone ');
    expect(features.loginMethods).toEqual(['phone', 'email']);
  });
});
