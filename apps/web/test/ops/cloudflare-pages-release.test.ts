// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyPagesProject, verifyPublicAssets, verifyPublicRevision } from '../../scripts/cloudflare-pages-release.mjs';

const env = {
  CLOUDFLARE_ACCOUNT_ID: 'account-id',
  CLOUDFLARE_PAGES_PROJECT: 'workeasy-app',
  CLOUDFLARE_API_TOKEN: 'test-token',
  VITE_SITE_URL: 'https://workeasy-app.pages.dev',
};
const project = {
  name: env.CLOUDFLARE_PAGES_PROJECT,
  production_branch: 'main',
  subdomain: 'workeasy-app.pages.dev',
  domains: ['workeasy-app.pages.dev', 'app.example.com'],
};
const success = (result: object) => Response.json({ success: true, result });

describe('Pages release verification', () => {
  it('reports only the names of missing Pages settings before making a request', async () => {
    const request = vi.fn<typeof fetch>();
    const incomplete = { ...env, CLOUDFLARE_ACCOUNT_ID: '', CLOUDFLARE_PAGES_PROJECT: '' };
    await expect(verifyPagesProject(incomplete, request))
      .rejects.toThrow(/^Configure no ambiente production: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_PAGES_PROJECT\.$/);
    expect(request).not.toHaveBeenCalled();
  });

  it('accepts a Pages subdomain only for the configured production project and branch', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(success(project))
      .mockResolvedValueOnce(success({ ...project, production_branch: 'preview' }));
    await expect(verifyPagesProject(env, request)).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith(
      'https://api.cloudflare.com/client/v4/accounts/account-id/pages/projects/workeasy-app',
      expect.objectContaining({ redirect: 'error' }),
    );
    await expect(verifyPagesProject(env, request)).rejects.toThrow(/branch de produção/);
  });

  it('requires the custom domain to be associated and active', async () => {
    const custom = { ...env, VITE_SITE_URL: 'https://app.example.com' };
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(success(project))
      .mockResolvedValueOnce(success({ name: 'app.example.com', status: 'pending' }))
      .mockResolvedValueOnce(success(project))
      .mockResolvedValueOnce(success({ name: 'app.example.com', status: 'active' }))
      .mockResolvedValueOnce(success(project));
    await expect(verifyPagesProject(custom, request)).rejects.toThrow(/ainda não está ativo/);
    await expect(verifyPagesProject(custom, request)).resolves.toBeUndefined();
    await expect(verifyPagesProject({ ...env, VITE_SITE_URL: 'https://other.pages.dev' }, request))
      .rejects.toThrow(/não está associado/);
  });

  it('requires the public origin to serve the exact revision without redirects', async () => {
    const commit = 'a'.repeat(40);
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ commit: 'b'.repeat(40) }))
      .mockResolvedValueOnce(Response.json({ commit }));
    await expect(verifyPublicRevision(env.VITE_SITE_URL, commit, request)).rejects.toThrow(/a revisão desta publicação/);
    await expect(verifyPublicRevision(env.VITE_SITE_URL, commit, request)).resolves.toBeUndefined();
    const [url, options] = request.mock.calls[0];
    expect(String(url)).toBe(`${env.VITE_SITE_URL}/.well-known/workeasy-release.json?commit=${commit}`);
    expect(options?.redirect).toBe('error');
    expect(options?.headers).not.toHaveProperty('Authorization');
  });
});

describe('files of the published site (DD251)', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'assets-'));
    writeFileSync(join(dir, 'Home-a1.js'), 'home()');
    writeFileSync(join(dir, 'index-b2.css'), 'a{}');
    writeFileSync(join(dir, '404.html'), '<p>');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const body: Record<string, string> = { 'Home-a1.js': 'home()', 'index-b2.css': 'a{}' };
  const nameOf = (url: unknown) => String(url).split('/').pop()!;
  const fast = { waitMs: 1000, pauseMs: 1 };

  it('asks for each file with and without Origin, and accepts only the bytes that were built', async () => {
    const request = vi.fn(async (url: unknown) => new Response(body[nameOf(url)]));
    await expect(verifyPublicAssets('https://app.example.com', { dir, request: request as unknown as typeof fetch, ...fast })).resolves.toBe(2);
    expect(request.mock.calls.map(call => String(call[0])).sort()).toEqual([
      'https://app.example.com/assets/Home-a1.js', 'https://app.example.com/assets/Home-a1.js',
      'https://app.example.com/assets/index-b2.css', 'https://app.example.com/assets/index-b2.css',
    ]);
  });

  it('waits for a file that is still on its way', async () => {
    let missing = 3;
    const request = vi.fn(async (url: unknown) => nameOf(url) === 'Home-a1.js' && missing-- > 0
      ? new Response('<html>', { status: 404 }) : new Response(body[nameOf(url)]));
    await expect(verifyPublicAssets('https://app.example.com', { dir, request: request as unknown as typeof fetch, ...fast })).resolves.toBe(2);
  });

  it('fails with the way out when a page is kept in the place of a file, even for the readers with Origin alone', async () => {
    const request = vi.fn(async (url: unknown, options?: RequestInit) =>
      nameOf(url) === 'Home-a1.js' && (options?.headers as Record<string, string>).Origin
        ? new Response('<html>app', { headers: { 'content-type': 'text/html' } }) : new Response(body[nameOf(url)]));
    await expect(verifyPublicAssets('https://app.example.com', { dir, request: request as unknown as typeof fetch, waitMs: 5, pauseMs: 1 }))
      .rejects.toThrow(/1 arquivo\(s\).*Home-a1\.js.*Purge Everything/);
  });
});
