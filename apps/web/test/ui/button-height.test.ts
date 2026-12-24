import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const screens = ['pages', 'components'].flatMap(folder =>
  (readdirSync(join(ROOT, folder), { recursive: true }) as string[]).filter(file => file.endsWith('.tsx')).map(file => join(folder, file)),
);

// The shared buttons carry max-sm:min-h-11, which comes later in the stylesheet than min-h-12: without the "!" the
// button stays at 44 px on a phone while the class says 48 px.
const LOST = /(?:primaryButton|secondaryButton|dangerButton|<Button\b)[^>\n]*\bmin-h-1[2-9](?!!)/;

describe('height of the shared buttons', () => {
  it('catches a taller height that phones would ignore', () => {
    expect('className={`${primaryButton} w-full min-h-12`}').toMatch(LOST);
    expect('<Button variant="danger" className="min-h-12 text-base">').toMatch(LOST);
    expect('className={`${primaryButton} w-full min-h-12!`}').not.toMatch(LOST);
  });

  it('never asks for one without "!"', () => {
    expect(screens.length).toBeGreaterThan(100);
    expect(screens.filter(file => LOST.test(readFileSync(join(ROOT, file), 'utf8')))).toEqual([]);
  });
});
