import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { STATIC_PAGES } from '../../components/captacao/content';
import { comoFunciona, familias } from '../../copy/cliente/captacao';
import type { PublicSettings } from '../../config/features';
import type { FakeSupabase } from '../web/fakeSupabase';
import { CARE_LINE, renderCaptacao, seeAlsoLinks } from './render';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
/** The real one keeps the first answer for the whole session. */
let settings: () => Promise<Partial<PublicSettings>>;
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: async () => ({ ...original.DEFAULT_SETTINGS, ...(await settings()) }) };
});

const { supabase } = await import('../../lib/supabase');
const fake = supabase as unknown as FakeSupabase;

const careLinks = () => screen.queryAllByRole('link', { hidden: true }).filter(link => CARE_LINE.includes(link.getAttribute('href')!));

beforeEach(() => {
  localStorage.clear();
  fake.reset();
  settings = () => Promise.resolve({ careLineOpen: false });
});

// D12: the line is open to the accounts the owner chose, or to everybody
describe('the care line on the public pages', () => {
  it('closed, no page leads to it, and a family starts with an ordinary request', async () => {
    for (const { path, h1 } of STATIC_PAGES) {
      const view = renderCaptacao(path);
      await screen.findByRole('heading', { level: 1, name: h1 });
      await waitFor(() => expect(careLinks()).toEqual([]));
      view.unmount();
    }
    renderCaptacao('/para-familias');
    expect(await screen.findByRole('link', { name: familias.pedirCuidador })).toHaveAttribute('href', '/pedido?servico=cuidador-de-idosos');
    expect(screen.getByText(new RegExp(familias.fechada))).toBeInTheDocument();
  });

  it('is not offered while nobody has said that it is open', async () => {
    settings = () => new Promise(() => undefined);
    renderCaptacao('/para-familias');
    expect(await screen.findByRole('link', { name: familias.pedirCuidador })).toBeInTheDocument();
    expect(careLinks()).toEqual([]);
  });

  it('open to everybody, the pages offer it as their links say', async () => {
    settings = () => Promise.resolve({ careLineOpen: true });
    for (const { path, links } of STATIC_PAGES) {
      const view = renderCaptacao(path);
      await screen.findByRole('navigation', { name: 'Veja também' });
      await waitFor(() => expect(seeAlsoLinks()).toEqual(links.map(item => [item.label, item.to])));
      view.unmount();
    }
    renderCaptacao('/para-familias');
    await waitFor(() => expect(screen.getAllByRole('link', { name: familias.pedirPlantao })[0]).toHaveAttribute('href', '/cuidado'));
    expect(screen.queryByRole('link', { name: familias.pedirCuidador })).not.toBeInTheDocument();
    expect(screen.getByText(new RegExp(familias.aberta))).toBeInTheDocument();
  });

  it('open to this account, the pages offer it to her', async () => {
    fake.session = { access_token: 'test-token', user: { id: 'familia-1' } };
    fake.rpcs.care_access = () => ({ data: true, error: null });
    renderCaptacao('/para-familias');
    expect((await screen.findAllByRole('link', { name: familias.pedirPlantao }))[0]).toHaveAttribute('href', '/cuidado');
  });
});

describe('what a person sees first on the pages for who needs a service', () => {
  it.each([
    ['/como-funciona', comoFunciona.pedir],
    ['/para-familias', familias.pedirCuidador],
  ])('%s has the way to start before any other text to read, and the rest folded by question', async (path, start) => {
    const { container } = renderCaptacao(path);
    const [link] = await screen.findAllByRole('link', { name: start });
    // Only the title and one paragraph come before it
    const before = Array.from(container.querySelectorAll('h1, h2, h3, p, li')).filter(
      item => item.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(before.map(item => item.tagName)).toEqual(['H1', 'P']);
    const folds = Array.from(container.querySelectorAll('details'));
    expect(folds.length).toBeGreaterThan(5);
    for (const fold of folds) expect(fold.open).toBe(false);
    // Folded, not removed: search engines and who opens a question still read the paragraphs of the page
    for (const paragraph of STATIC_PAGES.find(page => page.path === path)!.paragraphs) {
      expect(screen.getByText(paragraph).closest('details')).not.toBeNull();
    }
  });
});
