import { db, unwrap } from './client';
import { guard } from './proErrors';

/**
 * Corrects the registry number of an occupation after the team refused it. The database sends a changed number or
 * state back to review, and ignores the same ones again (private.apply_registry_rule).
 */
export const correctRegistry = (providerId: string, occupation: string, registry: { number: string; uf: string }): Promise<void> =>
  guard(async () => {
    // Asks for the row back: a correction that reached no row is a failure, not a success
    unwrap<{ registry_status: string }>(
      await db()
        .from('provider_occupations')
        .update({ registry_number: registry.number.trim(), registry_uf: registry.uf })
        .eq('provider_id', providerId)
        .eq('occupation_slug', occupation)
        .select('registry_status')
        .single(),
    );
  });
