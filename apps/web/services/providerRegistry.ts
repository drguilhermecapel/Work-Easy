import type { Tables } from '../lib/database.types';
import { db, unwrap } from './client';
import { guard } from './proErrors';

type RegistryRow = Pick<Tables<'provider_occupations'>, 'registry_status'>;

/**
 * Corrects the registry number of an occupation after the team refused it, and says where the registry stands now. The
 * database sends a changed number or state back to review, unless the team already refused that one too ('rejected'
 * again), and ignores the same ones again (private.apply_registry_rule).
 */
export const correctRegistry = (
  providerId: string,
  occupation: string,
  registry: { number: string; uf: string },
): Promise<RegistryRow['registry_status']> =>
  guard(async () => {
    // Asks for the row back: a correction that reached no row is a failure, not a success
    const row = unwrap<RegistryRow>(
      await db()
        .from('provider_occupations')
        .update({ registry_number: registry.number.trim(), registry_uf: registry.uf })
        .eq('provider_id', providerId)
        .eq('occupation_slug', occupation)
        .select('registry_status')
        .single(),
    );
    return row.registry_status;
  });
