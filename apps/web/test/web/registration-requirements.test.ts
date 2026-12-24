// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import policies from '../../catalog/policies.json';
import { PHOTOS } from '../../pages/motorista/signupSteps';

// Plan FD-08: public.registration_requirements describes what the screens ask today, in the same order.
const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261223120001_registration_requirements.sql'), 'utf8');
const seeded = [...sql.matchAll(/\((\d+), '(provider|driver)', '([a-z_]+)', '([a-z]+)'\)/g)].map(([, , role, key, kind]) => ({ role, key, kind }));

describe('registration requirements', () => {
  it('list the photos of the driver in the order the screen asks for them', () => {
    expect(seeded.filter(r => r.role === 'driver' && ['document', 'selfie'].includes(r.kind)).map(r => r.key)).toEqual(PHOTOS);
  });

  it('list for everyone only the steps every occupation has', () => {
    const steps = Object.values(policies as unknown as Record<string, { verification: string[] }>).map(policy => policy.verification);
    expect(steps.length).toBeGreaterThan(1000);
    expect(steps.every(list => list.includes('documento_selfie') && list.includes('cadastro_fiscal'))).toBe(true);
    expect(seeded.filter(r => r.role === 'provider' && r.kind !== 'field').map(r => r.key)).toEqual(['documento', 'selfie', 'cadastro_fiscal']);
  });
});
