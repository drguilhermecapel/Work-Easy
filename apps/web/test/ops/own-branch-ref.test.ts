// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';

// GitHub entrega também commits de cópias do repositório: a prévia e o APK só montam o que já está em uma branch daqui.
interface Step { uses?: string; run?: string; with?: Record<string, unknown> }
const steps = (file: string): Step[] => {
  const wf = parse(readFileSync(join(process.cwd(), '..', '..', '.github', 'workflows', file), 'utf8')) as { jobs: Record<string, { steps: Step[] }> };
  return Object.values(wf.jobs).map(job => job.steps).find(list => list.some(step => step.uses?.startsWith('actions/checkout@'))) ?? [];
};

describe.each(['preview-web.yml', 'apk-ensaio.yml'])('%s', file => {
  const list = steps(file);
  const checkout = list.findIndex(step => step.uses?.startsWith('actions/checkout@'));
  const guard = list[checkout + 1]?.run ?? 'exit 9';
  let dir = '';
  const git = (...args: string[]) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir });
  const verdict = () => spawnSync('bash', ['-e', '-c', guard], { cwd: dir }).status;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'ref-'));
    git('init', '-q');
    git('commit', '-q', '--allow-empty', '-m', 'daqui');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('confere a origem logo depois de baixar o código, com todas as branches', () => {
    expect(list[checkout].with?.['fetch-depth']).toBe(0);
    expect(verdict()).toBe(0);
    git('commit', '-q', '--allow-empty', '-m', 'de fora');
    expect(verdict()).toBe(1);
  });
});
