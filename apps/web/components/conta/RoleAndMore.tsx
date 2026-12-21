import React, { useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, ChevronRight, ShoppingBag } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { DEFAULT_SETTINGS, loadPublicSettings } from '../../config/features';
import { useAsync } from '../../lib/useAsync';
import { roleModeFor, setRoleMode, storedRoleMode, subscribeRoleMode, type RoleMode } from '../../lib/roleMode';
import { cardClassRoomy, cardRowLink } from '../ui/classes';
import { mais, papel } from '../../copy/cliente/conta';

/**
 * Minha conta in the simple mode (plan SC-01): the explicit choice between using the app as a client or as a
 * professional (only for whoever has a professional profile), and "Mais" with what left the menu, each item only
 * for whoever has access to it.
 */
const RoleAndMore: React.FC = () => {
  const auth = useAuth();
  const stored = useSyncExternalStore(subscribeRoleMode, storedRoleMode, () => null);
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const surfaces = settings.data?.surfaces ?? DEFAULT_SETTINGS.surfaces;
  const mode = roleModeFor(Boolean(auth.provider), stored);

  const more = [
    { label: mais.projeto, to: '/pedidos/projeto', show: mode === 'cliente' },
    { label: mais.plantoes, to: '/plantoes', show: surfaces.staffing },
    { label: mais.cuidado, to: auth.provider ? '/pro/plantoes' : '/cuidado', show: Boolean(auth.careAccess) },
    { label: mais.admin, to: '/admin', show: Boolean(auth.isAdmin) },
  ].filter(item => item.show);

  const choice = (value: RoleMode, label: string, hint: string, Icon: typeof Briefcase) => (
    <label
      className={`flex min-h-12 items-center gap-3 rounded-xl border p-3 focus-within:ring-2 focus-within:ring-primary/40 ${
        mode === value ? 'border-primary bg-primary/10' : 'border-gray-200 bg-white'
      }`}
    >
      <input type="radio" name="papel" value={value} checked={mode === value} onChange={() => setRoleMode(value)} className="sr-only" />
      <Icon size={20} className="text-primary shrink-0" aria-hidden="true" />
      <span className="flex flex-col">
        <span className="text-base font-semibold text-gray-800">{label}</span>
        <span className="text-sm text-gray-600">{hint}</span>
      </span>
    </label>
  );

  return (
    <>
      {auth.provider && (
        <section className={cardClassRoomy} aria-labelledby="conta-papel">
          <fieldset className="space-y-2">
            <legend id="conta-papel" className="font-bold text-gray-800 mb-1">
              {papel.title}
            </legend>
            <p className="text-sm text-gray-600 mb-2">{papel.intro}</p>
            {choice('cliente', papel.cliente, papel.clienteHint, ShoppingBag)}
            {choice('profissional', papel.profissional, papel.profissionalHint, Briefcase)}
          </fieldset>
        </section>
      )}
      {more.length > 0 && (
        <section className={cardClassRoomy} aria-labelledby="conta-mais">
          <h2 id="conta-mais" className="font-bold text-gray-800 mb-3">
            {mais.title}
          </h2>
          <ul className="space-y-2">
            {more.map(item => (
              <li key={item.to}>
                <Link to={item.to} className={cardRowLink}>
                  <span className="flex-1 text-base text-gray-800">{item.label}</span>
                  <ChevronRight size={20} className="text-gray-500" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
};

export default RoleAndMore;
