// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Plan FD-06: new screens take their buttons and choices from the simple kit (components/ui: Button, simpleButton,
// Chips, Select, LargeChoice), not a bare <button> or a native <select> styled anew each time. These are the counts
// outside the kit; they may only fall. A screen moved to the kit lowers the number in the same change.
const MAX_RAW_BUTTONS = 643;
const MAX_NATIVE_SELECTS = 153;

const ROOT = process.cwd();
const walk = (path: string, out: string[]): string[] => {
  if (statSync(path).isDirectory()) for (const entry of readdirSync(path)) walk(join(path, entry), out);
  else if (path.endsWith('.tsx')) out.push(relative(ROOT, path).split('\\').join('/'));
  return out;
};

const count = (pattern: RegExp) =>
  ['App.tsx', 'AppShell.tsx', 'components', 'pages']
    .flatMap(source => walk(join(ROOT, source), []))
    // the kit itself, and the preview-only showcase of it (pages/dev, never in the published site)
    .filter(file => !file.startsWith('components/ui/') && !file.startsWith('pages/dev/'))
    .reduce((total, file) => total + (readFileSync(join(ROOT, file), 'utf8').match(pattern)?.length ?? 0), 0);

describe('raw controls outside the simple kit', () => {
  it('bare <button> elements only fall', () => {
    expect(count(/<button\b/g)).toBeLessThanOrEqual(MAX_RAW_BUTTONS);
  });

  it('native <select> elements only fall', () => {
    expect(count(/<select\b/g)).toBeLessThanOrEqual(MAX_NATIVE_SELECTS);
  });
});
