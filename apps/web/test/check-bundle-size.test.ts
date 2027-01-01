import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';

// The gate is a plain Node script: run it the way `npm run check:size` does, on a throwaway dist.
const ROOT = process.cwd();
const SCRIPT = join(ROOT, 'scripts', 'check-bundle-size.mjs');

const made: string[] = [];

/** A dist folder whose index.html loads one entry script of the given contents. */
const makeDist = (entry: Buffer): string => {
  const dist = mkdtempSync(join(tmpdir(), 'check-size-'));
  made.push(dist);
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'assets', 'index-AbC123xY.js'), entry);
  writeFileSync(
    join(dist, 'index.html'),
    '<!doctype html><script type="module" src="/assets/index-AbC123xY.js"></script>',
  );
  return dist;
};

const runGate = (dist: string, json = false) =>
  spawnSync(process.execPath, [SCRIPT, '--dist', dist, ...(json ? ['--json'] : [])], { encoding: 'utf8' });

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('check-bundle-size', () => {
  it('passes a build well inside the budgets', () => {
    const result = runGate(makeDist(Buffer.from('console.log("hello");'.repeat(20))));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('carga inicial');
    expect(result.stdout).not.toContain('ACIMA');
    expect(result.stdout).toContain('inventário: todos os scripts');
    const { results } = JSON.parse(runGate(makeDist(Buffer.from('0')), true).stdout);
    expect(Object.fromEntries(results.map(({ key, budget }: { key: string; budget: number }) => [key, budget / 1024])))
      .toEqual({ initial: 192, home: 320, route: 15, catalog: 135, policies: 10, css: 15, theme: 3, maps: 470, mobility: 384, shifts: 105, busca: 10, total: 760 });
  });

  it('fails when the first load grows past its budget, and names the line that is over', () => {
    // Random bytes do not compress: 250 kB of them is about 250 kB of gzip, over the budget of the first load.
    const heavy = Buffer.from(randomBytes(250_000).toString('base64'));
    const result = runGate(makeDist(heavy));
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('ACIMA');
    expect(result.stderr).toContain('orçamento(s) estourado(s)');
  });

  it.each(['maplibre-gl-csp', 'maplibre-gl'])(
    'budgets the optional %s distribution separately, including its worker', (renderer) => {
      const dist = makeDist(Buffer.from('0'));
      const name = renderer + '-AbC123xY.js';
      writeFileSync(join(dist, 'assets', name), randomBytes(220_000));
      expect(runGate(dist).status).toBe(0);
      writeFileSync(join(dist, 'assets', renderer + '-worker-AbC123xY.js'), randomBytes(300_000));
      expect(runGate(dist).stdout).toMatch(/ACIMA mapa opcional/);
      writeFileSync(join(dist, 'index.html'), '<script src="/assets/' + name + '"></script>');
      expect(runGate(dist).stdout).toMatch(/ACIMA carga inicial/);
      writeFileSync(join(dist, 'assets', 'OutraPagina-AbC123xY.js'), randomBytes(19_000));
      expect(runGate(dist).stdout).toMatch(/ACIMA maior página/);
    },
  );

  it('measures the optional QR decoder separately but still limits the shift screens and eager imports', () => {
    const dist = makeDist(Buffer.from('0'));
    const qr = 'jsQR-AbC123xY.js';
    writeFileSync(join(dist, 'assets', qr), randomBytes(48_000));
    expect(runGate(dist).status).toBe(0);
    writeFileSync(join(dist, 'assets', 'Ponto-AbC123xY.js'), randomBytes(18_000));
    expect(runGate(dist).stdout).toMatch(/ACIMA maior página/);
    writeFileSync(join(dist, 'assets', qr), randomBytes(110_000));
    expect(runGate(dist).stdout).toMatch(/ACIMA plantões/);
    writeFileSync(join(dist, 'index.html'), '<script src="/assets/' + qr + '"></script>');
    const eager = JSON.parse(runGate(dist, true).stdout).summary;
    expect(eager.initial).toBeGreaterThan(105_000);
    expect(eager.shifts).toBeLessThan(20_000);
  });

  it('measures the optional dark theme stylesheet apart, unless index.html loads it', () => {
    const dist = makeDist(Buffer.from('0'));
    const app = 'index-AbC123xY.css';
    const theme = 'theme-dark-AbC123xY.css';
    const html = (...sheets: string[]) => writeFileSync(join(dist, 'index.html'),
      '<!doctype html><script type="module" src="/assets/index-AbC123xY.js"></script>'
      + sheets.map(sheet => `<link rel="stylesheet" href="/assets/${sheet}">`).join(''));
    // 14.4 kB of app CSS is inside its 15 kB; 1.5 kB of theme beside it would not fit in the same line
    writeFileSync(join(dist, 'assets', app), randomBytes(14_700));
    writeFileSync(join(dist, 'assets', theme), randomBytes(1_500));
    html(app);
    const apart = runGate(dist);
    expect(apart.status).toBe(0);
    expect(apart.stdout).toContain('tema escuro opcional');
    // A theme that outgrows its own ceiling fails on its own line
    writeFileSync(join(dist, 'assets', theme), randomBytes(3_500));
    const heavy = runGate(dist);
    expect(heavy.stdout).toMatch(/ACIMA tema escuro opcional/);
    expect(heavy.stdout).not.toMatch(/ACIMA CSS do aplicativo/);
    // Loaded on first paint it is ordinary CSS again: no exemption
    writeFileSync(join(dist, 'assets', theme), randomBytes(1_500));
    html(app, theme);
    const eager = runGate(dist);
    expect(eager.stdout).toMatch(/ACIMA CSS do aplicativo/);
    expect(eager.stdout).not.toMatch(/ACIMA tema escuro opcional/);
  });

  it('charges lazy route styles to mobility and eager styles to CSS and the shell', () => {
    const dist = makeDist(Buffer.from('0'));
    const name = 'DirectRideRequest-AbC123xY.css';
    writeFileSync(join(dist, 'assets', name), randomBytes(19_000));
    const { summary } = JSON.parse(runGate(dist, true).stdout);
    expect(summary.mobility).toBeGreaterThan(18_000);
    expect(summary.css).toBe(0);
    writeFileSync(join(dist, 'index.html'), '<link rel="stylesheet" href="/assets/' + name + '">');
    const eager = JSON.parse(runGate(dist, true).stdout).summary;
    expect(eager.css).toBe(summary.mobility);
    expect(eager.initial).toBe(eager.css);
    expect(eager.mobility).toBe(0);
  });

  it('keeps the per-page limit on optional mobility routes and adds their combined cost', () => {
    const dist = makeDist(Buffer.from('0'));
    const chunk = (name: string, bytes = 14_000) => writeFileSync(join(dist, 'assets', name + '-AbC123xY.js'), randomBytes(bytes));
    // Six rider, driver and operation chunks at 14 kB: 84 kB, inside the 300 kB of the group
    for (const name of ['Corridas', 'Motorista', 'Operacao', 'RideDriverIdentity', 'RideAftercare', 'RideCheckout']) chunk(name);
    expect(runGate(dist).status).toBe(0);
    // The pages of groups, company and fleet, the invite views and the operator console belong to the same group
    for (const name of ['Grupos', 'Empresa', 'Frota', 'FleetPanel', 'RideParties', 'AccountInvite']) chunk(name);
    // Twelve chunks at 14 kB: about 164 kB, still inside the group
    expect(runGate(dist).stdout).not.toMatch(/ACIMA jornadas opcionais/);
    // The complete modality journeys and operating registries belong to it too, and push it over the ceiling
    for (const name of ['Modalidades', 'ShuttleSeats', 'HourlyBlock', 'Intercity', 'RideModeTransit', 'RideModeRental',
      'RideModePoolRegistry', 'RideModeAutonomous', 'TransitPanel', 'RentalPanel', 'AutonomousPanel', 'RideArrivingStep', 'DriveMode', 'driverPush', 'RideEndStep', 'RideHistory', 'RideNow']) chunk(name);
    const over = runGate(dist);
    expect(over.stdout).toMatch(/ACIMA jornadas opcionais/);
    expect(over.stdout).not.toMatch(/ACIMA JavaScript do app/);
    chunk('Corridas', 17_000);
    expect(runGate(dist).stdout).toMatch(/ACIMA maior página/);
  });

  it('attributes completion panels while keeping ambiguous names and every byte in the inventory', () => {
    const entry = Buffer.from('0');
    const dist = makeDist(entry);
    let mobility = 0;
    let total = gzipSync(entry).length;
    for (const name of ['RideModeTransit', 'RideModeRental', 'RideModePoolRegistry', 'RideModeAutonomous', 'RouteCases', 'RideActivation',
      'RideRequestFlow', 'QuoteForm']) {
      const content = randomBytes(10_000);
      writeFileSync(join(dist, 'assets', name + '-AbC123xY.js'), content);
      mobility += gzipSync(content).length;
    }
    for (const name of ['labels', 'ui', 'AnotherFeature']) {
      const content = randomBytes(10_000);
      writeFileSync(join(dist, 'assets', name + '-AbC123xY.js'), content);
      total += gzipSync(content).length;
    }
    const result = runGate(dist, true);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).summary).toMatchObject({ mobility, total, allScripts: mobility + total });
  });

  it.each(['Grupos', 'RideModeTransit'])('charges an eager %s chunk to the first load and total, not to the optional group', (chunk) => {
    const dist = makeDist(Buffer.from('0'));
    const name = chunk + '-AbC123xY.js';
    writeFileSync(join(dist, 'assets', name), randomBytes(200_000));
    writeFileSync(join(dist, 'index.html'), '<script src="/assets/' + name + '"></script>');
    const result = runGate(dist);
    expect(result.stdout).toMatch(/ACIMA carga inicial/);
    expect(result.stdout).not.toMatch(/ACIMA jornadas opcionais/);
    const { summary } = JSON.parse(runGate(dist, true).stdout);
    expect(summary.mobility).toBe(0);
    expect(summary.total).toBeGreaterThanOrEqual(summary.initial);
  });

  it('measures the lazy lexical search (SC-02) apart from total, unless index.html loads it', () => {
    const dist = makeDist(Buffer.from('0'));
    const chunk = (name: string, bytes: number) => writeFileSync(join(dist, 'assets', name + '-AbC123xY.js'), randomBytes(bytes));
    chunk('lexicalSearch', 3_000);
    chunk('intents', 3_000);
    chunk('SearchFallback', 1_500);
    const apart = JSON.parse(runGate(dist, true).stdout).summary;
    expect(apart.busca).toBeGreaterThan(7_000);
    expect(apart.total).toBeLessThan(100);
    expect(runGate(dist).status).toBe(0);
    // Past its own 10 kB ceiling it fails on its own line
    chunk('intents', 9_000);
    expect(runGate(dist).stdout).toMatch(/ACIMA busca por frase/);
    // Loaded on first paint it is charged to the first load, not exempted
    writeFileSync(join(dist, 'index.html'), '<script src="/assets/intents-AbC123xY.js"></script>');
    const eager = JSON.parse(runGate(dist, true).stdout).summary;
    expect(eager.busca).toBeLessThan(5_000);
    expect(eager.initial).toBeGreaterThan(9_000);
  });

  // Taken as one object, the environment goes whole into the script, with the data of the company, once per use
  it('is not spent on the variables of the build: each one is read by its name', () => {
    const sources = import.meta.glob<string>(
      ['../{components,config,contexts,copy,catalog,lib,pages,platform,services,utils}/**/*.{ts,tsx}', '../*.tsx'],
      { query: '?raw', import: 'default', eager: true },
    );
    expect(Object.keys(sources).length).toBeGreaterThan(300);
    expect(Object.keys(sources).filter(path => /import\.meta\.env(?!\.)/.test(sources[path]))).toEqual([]);
  });

  it('exits with 2 when there is no build to read', () => {
    const missing = join(tmpdir(), `check-size-missing-${process.pid}-${Date.now()}`);
    const result = runGate(missing);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('rode "npm run build" antes');
  });
});
