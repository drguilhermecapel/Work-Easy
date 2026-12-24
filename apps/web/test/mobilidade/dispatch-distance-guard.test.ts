import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Plan DM-01: the distance of the dispatch lives in one migration, so that changing to PostGIS changes one place.
const HOME = '20261222190001_ride_driver_positions.sql';
const DISTANCE = /\b(?:asin|acos|atan2|radians|cosd|sind)\s*\(|\bst_(?:distance|dwithin)|<->|\bpostgis\b/i;
const code = (sql: string) => sql.replace(/--.*$/gm, '');

describe('distance in the database (plan DM-01)', () => {
  it('no later migration computes a distance on its own', () => {
    const later = readdirSync('supabase/migrations').filter(name => name.endsWith('.sql') && name > HOME);
    expect(later.filter(name => DISTANCE.test(code(readFileSync(`supabase/migrations/${name}`, 'utf8'))))).toEqual([]);
  });

  it('and the rule recognises one', () => {
    expect(DISTANCE.test(code(readFileSync(`supabase/migrations/${HOME}`, 'utf8')))).toBe(true);
    expect(DISTANCE.test(code('select 1; -- radians(x)'))).toBe(false);
  });
});
