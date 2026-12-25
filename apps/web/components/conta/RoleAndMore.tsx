import React, { useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { DEFAULT_SETTINGS, loadPublicSettings } from '../../config/features';
import { useAsync } from '../../lib/useAsync';
import { roleModeFor, storedRoleMode, subscribeRoleMode } from '../../lib/roleMode';
import { useJourney } from '../../lib/useJourney';
import { cardRowLink } from '../ui/classes';
import { mais } from '../../copy/cliente/conta';

/**
 * First links of Minha conta (plan SC-01): for whoever came from the work area, whose menus have no request in them,
 * the way to ask for a service (DD237), and what left the menu, each item only for whoever has access to it.
 */
const RoleAndMore: React.FC = () => {
  const auth = useAuth();
  const stored = useSyncExternalStore(subscribeRoleMode, storedRoleMode, () => null);
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const surfaces = settings.data?.surfaces ?? DEFAULT_SETTINGS.surfaces;
  const { isNew } = useJourney('cliente');

  const links = [
    { label: mais.preciso, to: '/', show: roleModeFor(Boolean(auth.provider), stored) === 'profissional' },
    // On the old screens, no menu of who works leads to what they asked for
    { label: mais.pedidos, to: '/pedidos', show: !isNew && Boolean(auth.provider) },
    { label: mais.plantoes, to: '/plantoes', show: surfaces.staffing },
    { label: mais.cuidado, to: auth.provider ? '/pro/plantoes' : '/cuidado', show: Boolean(auth.careAccess) },
    { label: mais.admin, to: '/admin', show: Boolean(auth.isAdmin) },
  ].filter(item => item.show);

  if (links.length === 0) return null;
  return (
    <ul className="space-y-4">
      {links.map(item => (
        <li key={item.to}>
          <Link to={item.to} className={cardRowLink}>
            <span className="flex-1 text-base font-semibold text-gray-800">{item.label}</span>
            <ChevronRight size={20} className="text-gray-500" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
};

export default RoleAndMore;
