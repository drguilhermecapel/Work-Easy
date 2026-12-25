import { DEFAULT_SETTINGS, features, loadPublicSettings } from '../../config/features';
import { useAuth } from '../../contexts/AuthContext';
import { useAsync } from '../../lib/useAsync';

/**
 * Whether these pages may lead to the care line (D12): it is open to everybody, or to this account. While the answer
 * is on its way, or cannot be read, it counts as closed, so nobody is sent to a door that does not open.
 */
export const useCareLine = (): boolean => {
  const { careAccess } = useAuth();
  const settings = useAsync(loadPublicSettings, 'public-settings').data ?? DEFAULT_SETTINGS;
  return features.careLineInBuild && (Boolean(careAccess) || settings.careLineOpen);
};
