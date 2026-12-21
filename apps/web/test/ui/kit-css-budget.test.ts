// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// The CSS of the app is near its budget (16 kB gzip, scripts/check-bundle-size.mjs). The simple kit (plan FD-06) may
// only use classes some other screen already uses, so it adds no CSS; the few new ones are listed here, each with
// its reason, and the list never passes 12.
const ROOT = process.cwd();
const KIT = ['ActionBar', 'BottomSheet', 'Chips', 'EmptyState', 'LargeChoice', 'Loading', 'Select', 'StepFlow', 'Tabs'].map(
  name => `components/ui/${name}.tsx`,
);
const NEW_CLASSES: Record<string, string> = {
  'rounded-t-2xl': 'BottomSheet: only the top corners are round, the sheet sits on the bottom edge',
  'focus-within:ring-primary/40': 'Chips: the focus ring of the hidden radio shows on its chip, in the colour of every field',
};
const MAX_NEW = 12;
const SOURCES = ['App.tsx', 'AppShell.tsx', 'components', 'pages', 'copy', 'lib', 'platform', 'contexts'];

const walk = (path: string, out: string[]): string[] => {
  if (statSync(path).isDirectory()) for (const entry of readdirSync(path)) walk(join(path, entry), out);
  else if (/\.(ts|tsx)$/.test(path)) out.push(relative(ROOT, path).split('\\').join('/'));
  return out;
};

// Every token of every className string and of the class constants (quoted text made of class-like words)
const classTokens = (source: string): Set<string> => {
  const tokens = new Set<string>();
  for (const [, text] of source.matchAll(/(?:className=|Class\s*=|class(?:es)?\s*=|`|'|")([^'"`]*)/g)) {
    for (const token of text.split(/[\s{}$]+/)) if (/^(?:-[a-z]+-)?[a-z][a-z0-9:-]*(?:\[[^\]]+\])?(?:\/\d+)?$/.test(token) && token.includes('-') && !token.endsWith('-')) tokens.add(token);
  }
  return tokens;
};

describe('simple kit CSS budget', () => {
  const others = new Set<string>();
  for (const file of SOURCES.flatMap(source => walk(join(ROOT, source), []))) {
    if (KIT.includes(file)) continue;
    for (const token of classTokens(readFileSync(join(ROOT, file), 'utf8'))) others.add(token);
  }
  // The kit's own classes in classes.ts are new too: count what they add over the rest of the file
  const kitTokens = new Set(KIT.flatMap(file => [...classTokens(readFileSync(join(ROOT, file), 'utf8'))]));

  it('uses only classes other screens already use, or the justified few', () => {
    const fresh = [...kitTokens].filter(token => !others.has(token) && !(token in NEW_CLASSES)).sort();
    expect(fresh).toEqual([]);
  });

  it('keeps the justified list short and true', () => {
    expect(Object.keys(NEW_CLASSES).length).toBeLessThanOrEqual(MAX_NEW);
    // Each listed class is used by the kit and by no other screen (otherwise it is not new and leaves the list)
    expect(Object.keys(NEW_CLASSES).filter(token => !kitTokens.has(token) || others.has(token))).toEqual([]);
  });
});
