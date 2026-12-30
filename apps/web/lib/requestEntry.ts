import { useLocation } from 'react-router-dom';
import { RIDE_DRIVERS } from '../catalog/rideDrivers.mjs';
import { features } from '../config/features';

// The ways into the request (/pedido) from the Home, the search and the lists of services.
//
// What the person typed goes with her as state of the navigation, never in the address: a phrase may say something
// private, and an address stays in the history and reaches the server. pages/cliente/PedidoGuiado.tsx reads it.

/** The request with the service already chosen. */
export const requestPath = (slug: string): string => `/pedido?servico=${slug}`;

/** A demo without the concierge number has nobody to take a request. */
export const requestWorks = (): boolean => features.backendEnabled || features.conciergeWhatsApp !== null;

/** Where a service of a list goes: straight to its request, or to the page about it when nobody can take one (and always for who drives). */
export const serviceHref = (slug: string): string => (requestWorks() && !RIDE_DRIVERS.has(slug) ? requestPath(slug) : `/servicos/${slug}`);

/** The `state` of a link that leaves a search; nothing when nothing was typed. */
export const phraseState = (typed: string): { frase: string } | undefined => {
  const frase = typed.trim();
  return frase ? { frase } : undefined;
};

/** What was typed in the search this screen was reached from, or ''. */
export const useTypedPhrase = (): string => {
  const state = useLocation().state as { frase?: unknown } | null;
  return typeof state?.frase === 'string' ? state.frase : '';
};
