import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { UserType, UserProfile } from '../types';
import { supabase, type AppSupabaseClient } from '../lib/supabase';
import { features } from '../config/features';
import { useAsync } from '../lib/useAsync';
import { fetchCareAccess, fetchIsAdmin, getMyProvider, getProfile } from '../services/account';
import { clearAccountDrafts } from '../lib/requestDraft';
import { withDevice } from '../lib/deviceNotices';
import { sendOtp, signOut as signOutService, verifyOtp as verifyOtpService, type OtpTarget } from '../services/auth';
import type { ProfileRow, ProviderRow } from '../services/types';

export type { OtpTarget };

interface AuthCommon {
  /**
   * The demo persona shown by the demo screens (Navbar, Dashboard, prontuário,
   * teleconsulta), switched by the role selector. Always fictitious, also with
   * a backend, so those screens never put mock data under a real person's name.
   * The real account is `authUser` / `profile` (mode 'backend').
   */
  user: UserProfile;
  /** Demo role switcher (changes only the demo persona). */
  switchRole: (role: UserType, isHealth?: boolean) => void;
  /** Demo: always true. Backend: there is a Supabase session. */
  isAuthenticated: boolean;
  /** True until the stored session (and then the profile) has been read. Always false in the demo. */
  loading: boolean;
}

/** No backend: fictitious data only; the account fields do not exist. */
export interface DemoAuth extends AuthCommon {
  mode: 'demo';
  session?: undefined;
  authUser?: undefined;
  profile?: undefined;
  provider?: undefined;
  isAdmin?: undefined;
  careAccess?: undefined;
  signInWithOtp?: undefined;
  verifyOtp?: undefined;
  signOut?: undefined;
  refreshProfile?: undefined;
}

/** Supabase configured: real session. Check `mode === 'backend'` and the functions are always there. */
export interface BackendAuth extends AuthCommon {
  mode: 'backend';
  session: Session | null;
  /** The Supabase Auth user (docs/ARQUITETURA.md calls it `user`; here `user` stays the demo persona). */
  authUser: User | null;
  profile: ProfileRow | null;
  provider: ProviderRow | null;
  /** Why the registration could not be read: then `provider: null` does not say that there is none. */
  providerError: unknown;
  isAdmin: boolean;
  /** The care line appears in this account's menu (services/account fetchCareAccess). */
  careAccess: boolean;
  signInWithOtp: (target: OtpTarget) => Promise<void>;
  /** Resolves to the signed-in user id. */
  verifyOtp: (target: OtpTarget, code: string) => Promise<string | null>;
  /** Ends the session and clears what this browser kept for the user (the request draft). */
  signOut: (scope?: 'local') => Promise<void>;
  /** Reloads profile, provider and admin flag (e.g. after editing the profile). */
  refreshProfile: () => void;
}

export type AuthContextType = DemoAuth | BackendAuth;

// Mock Users
const MOCK_CLIENT: UserProfile = {
  id: 'user-123',
  name: 'Maria Cliente',
  type: UserType.CLIENT,
  isHealthProfessional: false,
};

const MOCK_PROVIDER: UserProfile = {
  id: 'prov-456',
  name: 'João Pintor',
  type: UserType.PROVIDER,
  isHealthProfessional: false,
};

const MOCK_DOCTOR: UserProfile = {
  id: 'doc-789',
  name: 'Dr. Roberto Costa',
  type: UserType.PROVIDER,
  isHealthProfessional: true,
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Role switcher of the demo persona (also used by the demo screens when there is a backend). */
const useDemoPersona = () => {
  const [user, setUser] = useState<UserProfile>(MOCK_CLIENT);
  const switchRole = useCallback((role: UserType, isHealth: boolean = false) => {
    if (role === UserType.CLIENT) {
      setUser(MOCK_CLIENT);
    } else if (isHealth) {
      setUser(MOCK_DOCTOR);
    } else {
      setUser(MOCK_PROVIDER);
    }
  }, []);
  return { user, switchRole };
};

/** Demo mode: unchanged role switcher with fictitious users. */
const DemoAuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user, switchRole } = useDemoPersona();
  const value = useMemo<DemoAuth>(() => ({ user, switchRole, isAuthenticated: true, loading: false, mode: 'demo' }), [user, switchRole]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

interface AccountDetails {
  profile: ProfileRow | null;
  provider: ProviderRow | null;
  providerError: unknown;
  isAdmin: boolean;
  careAccess: boolean;
}

const NO_DETAILS: AccountDetails = { profile: null, provider: null, providerError: null, isAdmin: false, careAccess: false };

const loadDetails = async (userId: string | undefined, known: ProviderRow | null): Promise<AccountDetails> => {
  if (!userId) return NO_DETAILS;
  // Each part may fail on its own (e.g. RLS); the session stays usable
  const [profile, provider, isAdmin, careAccess] = await Promise.allSettled([
    getProfile(userId),
    getMyProvider(userId),
    fetchIsAdmin(),
    // A store build leaves the care line out altogether (features.careLineInBuild)
    features.careLineInBuild ? fetchCareAccess() : false,
  ]);
  // A failed reading keeps the record already known: null would say that there is no registration
  const providerRow = provider.status === 'fulfilled' ? provider.value : known;
  return {
    profile: profile.status === 'fulfilled' ? profile.value : null,
    provider: providerRow,
    providerError: provider.status === 'rejected' && !known ? provider.reason : null,
    isAdmin: isAdmin.status === 'fulfilled' && isAdmin.value,
    // Hidden on any failure: the menu entry is a convenience, the link still works
    careAccess: careAccess.status === 'fulfilled' && careAccess.value,
  };
};

/** Backend mode: real Supabase Auth session, profile, provider record and admin flag. */
const BackendAuthProvider: React.FC<{ client: AppSupabaseClient; children: ReactNode }> = ({ client, children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    let active = true;
    client.auth.getSession().then(
      ({ data }) => {
        if (!active) return;
        setSession(data.session);
        setSessionReady(true);
      },
      () => active && setSessionReady(true),
    );
    // No other Supabase call inside this callback: auth-js holds a lock while it runs
    const { data } = client.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      // Also covers a session ended elsewhere (another tab, expiry)
      if (event === 'SIGNED_OUT') {
        clearAccountDrafts();
        // Only in the browser, without Supabase
        void withDevice('dropPush');
      }
      setSession(next);
      setSessionReady(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  const authUser = session?.user ?? null;
  const userId = authUser?.id;
  // The notices of this device (FD-10) follow the person who is signed in
  useEffect(() => {
    if (userId) void withDevice('refreshPush', userId);
  }, [userId]);
  const known = useRef<{ userId?: string; provider: ProviderRow | null }>({ provider: null });
  const details = useAsync(async () => {
    const loaded = await loadDetails(userId, known.current.userId === userId ? known.current.provider : null);
    known.current = { userId, provider: loaded.provider };
    return loaded;
  }, userId ?? 'anonymous');
  const { profile, provider, providerError, isAdmin, careAccess } = details.data ?? NO_DETAILS;
  // Without it a professional sees the menu of a client: read again by itself, and at once when the network is back
  const { reload } = details;
  useEffect(() => {
    if (!providerError) return undefined;
    const again = setTimeout(reload, 20_000);
    window.addEventListener('online', reload);
    return () => {
      clearTimeout(again);
      window.removeEventListener('online', reload);
    };
  }, [providerError, reload]);

  const signInWithOtp = useCallback((target: OtpTarget) => sendOtp(target), []);
  const verifyOtp = useCallback((target: OtpTarget, code: string) => verifyOtpService(target, code), []);
  const signOut = useCallback(async (scope?: 'local') => {
    clearAccountDrafts();
    await withDevice('disablePush');
    await signOutService(scope);
  }, []);
  const { user, switchRole } = useDemoPersona();

  const value = useMemo<BackendAuth>(() => {
    return {
      user,
      switchRole,
      isAuthenticated: authUser !== null,
      mode: 'backend',
      loading: !sessionReady || (userId !== undefined && details.loading && !details.data),
      session,
      authUser,
      profile,
      provider,
      providerError,
      isAdmin,
      careAccess,
      signInWithOtp,
      verifyOtp,
      signOut,
      refreshProfile: details.reload,
    };
  }, [user, switchRole, authUser, userId, profile, provider, providerError, isAdmin, careAccess, session, sessionReady, details.loading, details.data, details.reload, signInWithOtp, verifyOtp, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) =>
  supabase ? <BackendAuthProvider client={supabase}>{children}</BackendAuthProvider> : <DemoAuthProvider>{children}</DemoAuthProvider>;

// The hook lives next to its provider on purpose; fast refresh still works for the provider.
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
