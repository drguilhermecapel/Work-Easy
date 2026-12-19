import { DEFAULT_SETTINGS, features, loadPublicSettings } from '../../config/features';
import { useAsync } from '../../lib/useAsync';
/**
 * The numbers an acquisition page may print. Every one is read from
 * platform_settings (public keys, readable without login); null means "not
 * read", and the pages then print no number at all.
 */
export interface PlatformFacts {
  /** proposal_limit: proposals one request can receive */
  proposalLimit: number | null;
  /** labor_lock_days_per_week */
  laborLockDays: number | null;
  /** Both commission switches are needed for new services. */
  commissionEnabled: boolean | null;
}

export const NO_FACTS: PlatformFacts = {
  proposalLimit: null,
  laborLockDays: null,
  commissionEnabled: null,
};

/** Demo mode and failed reads never present the fallback settings as live ones. */
export const loadPlatformFacts = async (): Promise<PlatformFacts> => {
  if (!features.backendEnabled) return NO_FACTS;
  const settings = await loadPublicSettings().catch(() => DEFAULT_SETTINGS);
  const read = settings !== DEFAULT_SETTINGS;
  return {
    proposalLimit: read ? settings.proposalLimit : null,
    laborLockDays: read ? settings.laborLockDaysPerWeek : null,
    commissionEnabled: read ? settings.commissionEnabled && settings.serviceRecurringCommissionEnabled : null,
  };
};

/** True when a backend is configured but none of the values could be read. */
export const nothingRead = (facts: PlatformFacts): boolean => Object.values(facts).every(value => value === null);

export const usePlatformFacts = (): { facts: PlatformFacts; loading: boolean } => {
  const state = useAsync(() => loadPlatformFacts(), 'platform-facts');
  return { facts: state.data ?? NO_FACTS, loading: state.loading };
};
