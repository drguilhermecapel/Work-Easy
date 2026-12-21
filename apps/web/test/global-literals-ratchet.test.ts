// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Plan FD-05: money, locale and time zone come from lib/market.ts, so a second market is a parameter, not a hunt
// through every screen. The literals below are counted per file outside the market modules; a count may only fall,
// and a file that is not in the baseline may not hold any. When a screen moves to formatMoney / APP_TIME_ZONE, lower
// its number (or drop its line) in global-literals-baseline.json in the same change.
const ROOT = process.cwd();
const SOURCES = ['App.tsx', 'AppShell.tsx', 'constants.tsx', 'policiesByArea.ts', 'types.ts', 'catalog', 'components',
  'config', 'contexts', 'copy', 'data', 'lib', 'pages', 'platform', 'services', 'utils'];
const ALLOWED = new Set(['lib/money.ts', 'lib/timezone.ts', 'lib/market.ts', 'catalog/prose.mjs']);
const LITERAL = /'BRL'|"BRL"|R\$|pt-BR|America\/Sao_Paulo/g;
const BASELINE_FILE = join(ROOT, 'test', 'global-literals-baseline.json');

function walk(path: string, out: string[]): string[] {
  if (statSync(path).isDirectory()) {
    for (const entry of readdirSync(path)) walk(join(path, entry), out);
  } else if (/\.(ts|tsx|mjs)$/.test(path)) {
    out.push(relative(ROOT, path).split('\\').join('/'));
  }
  return out;
}

function countLiterals(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const file of SOURCES.flatMap(source => walk(join(ROOT, source), [])).sort()) {
    if (ALLOWED.has(file)) continue;
    const found = readFileSync(join(ROOT, file), 'utf8').match(LITERAL)?.length ?? 0;
    if (found > 0) counts[file] = found;
  }
  return counts;
}

const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Record<string, number>;

describe('money, locale and time zone literals', () => {
  const counts = countLiterals();

  it('never appear in a file outside the baseline', () => {
    expect(Object.keys(counts).filter(file => !(file in baseline))).toEqual([]);
  });

  it('only fall in the files that still hold them', () => {
    const grown = Object.entries(counts)
      .filter(([file, found]) => found > (baseline[file] ?? 0))
      .map(([file, found]) => `${file}: ${found} > ${baseline[file]}`);
    expect(grown).toEqual([]);
  });

  it('keep the baseline honest: a file that dropped literals lowers its number', () => {
    const stale = Object.entries(baseline)
      .filter(([file, allowed]) => (counts[file] ?? 0) < allowed)
      .map(([file, allowed]) => `${file}: ${counts[file] ?? 0} < ${allowed}`);
    expect(stale).toEqual([]);
  });

  it('is never needed by the market modules themselves', () => {
    expect(Object.keys(baseline).filter(file => ALLOWED.has(file))).toEqual([]);
  });
});
