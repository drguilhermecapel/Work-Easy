// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// eslint.legacy-text.json lists the screens written before the text convention (plan FD-04). It only shrinks: when a
// screen moves its words to copy/, it leaves the list and this number goes down in the same change. Raising it needs a
// written reason in the pull request.
const LEGACY_MAX = 266;

const ROOT = process.cwd();
const { files } = JSON.parse(readFileSync(join(ROOT, 'eslint.legacy-text.json'), 'utf8')) as { files: string[] };

describe('legacy text list', () => {
  it('only shrinks', () => {
    expect(files.length).toBeLessThanOrEqual(LEGACY_MAX);
  });

  it('is sorted, without repeats, and names files that exist', () => {
    expect([...files].sort()).toEqual(files);
    expect(new Set(files).size).toBe(files.length);
    expect(files.filter(file => !existsSync(join(ROOT, file)))).toEqual([]);
  });

  it('never takes back a screen that already follows the convention', () => {
    const migrated = ['pages/conta/Entrar.tsx', 'components/ErrorAlert.tsx'];
    expect(files.filter(file => migrated.includes(file) || file.startsWith('copy/'))).toEqual([]);
  });
});
