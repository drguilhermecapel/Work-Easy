// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

// .github/workflows/apk-ensaio.yml (plan DM-02): the Android app of the rehearsal, never pointed at production.
const REPO = join(process.cwd(), '..', '..');
const text = readFileSync(join(REPO, '.github', 'workflows', 'apk-ensaio.yml'), 'utf8');
const workflow = parseYaml(text) as {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: { apk: { environment: string; steps: Array<{ name?: string; run?: string; uses?: string }> } };
};
const steps = workflow.jobs.apk.steps;
const at = (find: RegExp) => steps.findIndex(step => find.test(step.run ?? ''));

describe('workflow do APK de ensaio', () => {
  it('só roda a pedido, com leitura do código, no ambiente "preview"', () => {
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(workflow.jobs.apk.environment).toBe('preview');
  });
  it('lê só valores PREVIEW_ e recusa a produção antes do build', () => {
    const names = [...text.matchAll(/\$\{\{\s*(?:vars|secrets)\.(\w+)/g)].map(match => match[1]);
    expect(names.length).toBeGreaterThan(3);
    for (const name of names) expect(name).toMatch(/^PREVIEW_/);
    expect(at(/PRODUCTION_PROJECT/)).toBeGreaterThan(-1);
    expect(at(/PRODUCTION_PROJECT/)).toBeLessThan(at(/build:native/));
  });
  it('só liga o registro para avisos depois de gravar o arquivo do Firebase, antes do build', () => {
    const firebase = steps[at(/google-services\.json/)].run ?? '';
    expect(firebase.indexOf('exit 0')).toBeLessThan(firebase.indexOf('VITE_NATIVE_PUSH=1'));
    expect(at(/VITE_NATIVE_PUSH=1/)).toBeLessThan(at(/build:native/));
    expect(text.match(/VITE_NATIVE_PUSH/g)).toHaveLength(1);
  });
});
