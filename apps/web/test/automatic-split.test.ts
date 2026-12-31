// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('preauthorizes and captures once on confirmation, or collects Pix directly, without live requests', () => {
  const output = execFileSync(process.execPath, ['--experimental-transform-types', 'scripts/verify-automatic-split.mjs'], { encoding: 'utf8' });
  expect(output).toContain('automatic split checks passed');
});
