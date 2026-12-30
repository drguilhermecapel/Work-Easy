import { beforeEach, describe, expect, it, vi } from 'vitest';
import { profissionais as t } from '../../copy/cliente/profissionais';
import { ERROR_MESSAGES } from '../../lib/errors';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { newWorld, noAdmin, worldTables, type FakeSupabase } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: OccupationPage } = await import('../../pages/OccupationPage');
const fake = supabase as unknown as FakeSupabase;

const provider = (overrides: Record<string, unknown> = {}) => ({
  provider_id: 'prov-1',
  display_name: 'Ana Diarista',
  slug: 'ana-diarista',
  bio: 'Limpeza residencial há dez anos.',
  avatar_path: null,
  rating_avg: 4.5,
  rating_count: 8,
  price_min_cents: 18000,
  price_max_cents: 25000,
  unit: 'dia',
  registry_status: 'not_required',
  ...overrides,
});

// The page reads the occupation rules with use(): render inside an awaited act so the Suspense settles
const renderPage = async () => {
  await act(async () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/servicos/diarista']}>
          <Routes>
            <Route path="/servicos/:slug" element={<OccupationPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
  });
};

const searchCalls = () => fake.rpcCalls.filter(c => c.name === 'search_providers');

describe('providers section of /servicos/:slug with a backend', () => {
  beforeEach(() => {
    fake.reset();
    fake.tables = worldTables(newWorld());
    fake.rpcs = { ...noAdmin, search_providers: () => ({ data: [provider()], error: null }) };
  });

  it('lists real providers instead of the demonstration ones', async () => {
    await renderPage();
    const section = (await screen.findByRole('heading', { name: 'Quem faz este serviço' }, { timeout: 5000 })).closest('section') as HTMLElement;
    expect(await within(section).findByText('Ana Diarista', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(searchCalls()[0].args).toEqual({ p_occupation: 'diarista', p_neighborhood: null, p_limit: 20, p_offset: 0 });
    expect(within(section).getByText('4,5 (8 avaliações)')).toBeInTheDocument();
    expect(within(section).getByText('R$ 180,00 a R$ 250,00 por dia')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Ver página' })).toHaveAttribute('href', '/p/ana-diarista');
    expect(within(section).getByRole('link', { name: 'Agendar' })).toHaveAttribute('href', '/agendar/ana-diarista');
    expect(screen.queryByText('Profissionais de demonstração')).not.toBeInTheDocument();
    // One request button on the page, above the list
    expect(screen.getByRole('link', { name: 'Pedir este serviço' })).toHaveAttribute('href', '/pedido?servico=diarista');
    // No place is asked until the person wants one (DD252)
    expect(screen.queryByLabelText(t.bairro)).not.toBeInTheDocument();
  });

  it('shows no rating when the occupation does not rank by rating (the database returns null)', async () => {
    fake.rpcs.search_providers = () => ({ data: [provider({ rating_avg: null, rating_count: null })], error: null });
    await renderPage();
    await screen.findByText('Ana Diarista');
    expect(screen.queryByText(/avaliações\)|avaliação\)/)).not.toBeInTheDocument();
  });

  it('shows the registry as informed or confirmed by WorkEasy', async () => {
    fake.rpcs.search_providers = () => ({
      data: [provider({ registry_status: 'informed' }), provider({ provider_id: 'prov-2', display_name: 'Bia', slug: 'bia', registry_status: 'confirmed' })],
      error: null,
    });
    await renderPage();
    await screen.findByText('Ana Diarista');
    expect(screen.getByText('Registro profissional: informado pelo profissional')).toBeInTheDocument();
    expect(screen.getByText('Registro profissional: confirmado pelo WorkEasy')).toBeInTheDocument();
  });

  it.each([
    ['nobody offers it yet', () => ({ data: [], error: null })],
    ['the list cannot be read', () => ({ data: null, error: { message: 'Failed to fetch' } })],
  ])('is the request button alone when %s: no empty box, no error', async (_, answer) => {
    fake.rpcs.search_providers = answer;
    await renderPage();
    await vi.waitFor(() => expect(searchCalls()).toHaveLength(1));
    await act(async () => {});
    expect(screen.getByRole('link', { name: 'Pedir este serviço' })).toHaveAttribute('href', '/pedido?servico=diarista');
    expect(screen.queryByRole('heading', { name: 'Quem faz este serviço' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: t.onde })).not.toBeInTheDocument();
  });

  it('says so when the next page cannot be read, and keeps the people already on the screen', async () => {
    const full = Array.from({ length: 20 }, (_, i) => provider({ provider_id: `p-${i}`, display_name: `Profissional ${i}`, slug: `p-${i}` }));
    fake.rpcs.search_providers = args => ((args?.p_limit as number) > 20 ? { data: null, error: { message: 'Failed to fetch' } } : { data: full, error: null });
    const user = userEvent.setup();
    await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Ver mais profissionais' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR_MESSAGES.network);
    expect(screen.getByText('Profissional 0')).toBeInTheDocument();
  });

  it('asks for more results when a full page came back', async () => {
    const full = Array.from({ length: 20 }, (_, i) => provider({ provider_id: `p-${i}`, display_name: `Profissional ${i}`, slug: `p-${i}` }));
    fake.rpcs.search_providers = args => ({ data: (args?.p_limit as number) > 20 ? [...full, provider({ provider_id: 'p-20', display_name: 'Profissional 20', slug: 'p-20' })] : full, error: null });
    const user = userEvent.setup();
    await renderPage();
    await user.click(await screen.findByRole('button', { name: 'Ver mais profissionais' }));
    expect(await screen.findByText('Profissional 20')).toBeInTheDocument();
    expect(searchCalls().at(-1)?.args).toMatchObject({ p_limit: 40, p_offset: 0 });
    expect(screen.queryByRole('button', { name: 'Ver mais profissionais' })).not.toBeInTheDocument();
  });

  describe('where to look (DD252)', () => {
    const PLACES = [
      { id: 'nb-moema', city: 'São Paulo', name: 'Moema', slug: 'moema', zone: 'Sul' },
      { id: 'nb-capao', city: 'São Paulo', name: 'Capão Redondo', slug: 'capao-redondo', zone: 'Sul' },
    ];
    const ana = provider({ is_primary: true, main_occupation: 'diarista', other_occupations: ['passadeira', 'baba', 'pintor', 'jardineiro'], place_name: 'Moema', distance_km: null });
    const bia = provider({ provider_id: 'prov-2', display_name: 'Bia', slug: 'bia', is_primary: false, main_occupation: 'passadeira', other_occupations: [], place_name: 'Capão Redondo', distance_km: 14.4 });
    /** Who the database would answer for each choice. */
    let answers: (args: Record<string, unknown>) => unknown[];
    const lastSearch = () => searchCalls().at(-1)?.args;
    const cards = () => within(screen.getByRole('region', { name: t.titulo })).queryAllByRole('link', { name: t.verPagina }).map(link => link.getAttribute('href'));
    const choose = (name: string) => userEvent.click(screen.getByRole('radio', { name }));
    const say = async (name: string) => {
      await userEvent.type(await screen.findByLabelText(t.bairro), name);
      await waitFor(() => expect(lastSearch()).toMatchObject({ p_neighborhood: PLACES.find(place => place.name === name)!.id }));
    };

    beforeEach(() => {
      fake.tables.neighborhoods = () => ({ data: PLACES, error: null });
      answers = args => (args.p_scope === 'place' ? [ana] : [ana, bia]);
      fake.rpcs.search_providers = args => ({ data: answers(args ?? {}), error: null });
    });

    it('starts at "Tanto faz": from any place, everybody, each one once', async () => {
      await renderPage();
      await screen.findByText('Bia');
      expect(screen.getByRole('radio', { name: t.tantoFaz })).toBeChecked();
      expect(cards()).toEqual(['/p/ana-diarista', '/p/bia']);
      expect(screen.queryByLabelText(t.bairro)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.verTodos })).not.toBeInTheDocument();
    });

    it('one place: asks which, keeps everybody until it is said, and then only who is there', async () => {
      await renderPage();
      await screen.findByText('Bia');
      await choose(t.umBairro);
      expect(screen.getByText(t.escolhaBairro)).toBeInTheDocument();
      expect(cards()).toHaveLength(2);
      expect(searchCalls()).toHaveLength(1);
      await say('Moema');
      expect(lastSearch()).toEqual({ p_occupation: 'diarista', p_neighborhood: 'nb-moema', p_limit: 20, p_offset: 0, p_scope: 'place' });
      await waitFor(() => expect(cards()).toEqual(['/p/ana-diarista']));
    });

    it('near a place: 10 km, or another distance', async () => {
      await renderPage();
      await screen.findByText('Bia');
      await choose(t.perto);
      await say('Moema');
      expect(lastSearch()).toMatchObject({ p_scope: 'radius', p_radius_km: 10 });
      expect(screen.getAllByRole('radio', { name: / km$/ }).map(option => option.closest('label')?.textContent)).toEqual(['5 km', '10 km', '20 km', '50 km']);
      await choose('20 km');
      await waitFor(() => expect(lastSearch()).toMatchObject({ p_scope: 'radius', p_radius_km: 20 }));
    });

    it('nobody in the place: says so, and one tap shows everybody, the place still first', async () => {
      answers = args => (args.p_scope ? [] : [ana, bia]);
      await renderPage();
      await screen.findByText('Bia');
      await choose(t.umBairro);
      await say('Moema');
      expect(await screen.findByText(t.ninguemBairro('Moema'))).toHaveAttribute('role', 'status');
      expect(cards()).toEqual([]);
      await userEvent.click(screen.getByRole('button', { name: 'Ver profissionais em qualquer bairro (Tanto faz)' }));
      expect(await screen.findByText('Bia')).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: t.tantoFaz })).toBeChecked();
      expect(lastSearch()).toEqual({ p_occupation: 'diarista', p_neighborhood: 'nb-moema', p_limit: 20, p_offset: 0 });
      expect(screen.getByText('Capão Redondo, a cerca de 14 km')).toBeInTheDocument();
    });

    it('few in the place: the radius grows one step at a time, up to the largest', async () => {
      answers = args => (args.p_scope ? [ana] : [ana, bia]);
      await renderPage();
      await screen.findByText('Bia');
      await choose(t.umBairro);
      await say('Moema');
      expect(await screen.findByText(t.poucos)).toBeInTheDocument();
      for (const km of [10, 20, 50]) {
        await userEvent.click(await screen.findByRole('button', { name: t.ampliar(km) }));
        await waitFor(() => expect(lastSearch()).toMatchObject({ p_scope: 'radius', p_radius_km: km }));
        expect(screen.getByRole('radio', { name: t.km(km) })).toBeChecked();
      }
      await screen.findByRole('button', { name: t.verTodos });
      expect(screen.queryByRole('button', { name: /^Ampliar/ })).not.toBeInTheDocument();
    });

    it('a choice that cannot be read shows the failure, never the people of another choice', async () => {
      await renderPage();
      await screen.findByText('Bia');
      fake.rpcs.search_providers = args => (args?.p_scope ? { data: null, error: { message: 'Failed to fetch' } } : { data: [ana, bia], error: null });
      await choose(t.umBairro);
      await say('Moema');
      expect(await screen.findByRole('alert')).toHaveTextContent(ERROR_MESSAGES.network);
      expect(cards()).toEqual([]);
      expect(screen.queryByText(t.ninguemBairro('Moema'))).not.toBeInTheDocument();
    });

    it('the card says the main work, some of the others and how many more', async () => {
      await renderPage();
      const card = (await screen.findByText('Ana Diarista')).closest('li')!;
      expect(within(card).getByText(t.principal('Diarista'))).toBeInTheDocument();
      expect(within(within(card).getByRole('list', { name: t.tambem })).getAllByRole('listitem').map(item => item.textContent)).toEqual(['Passadeira', 'Babá', '+2 serviços']);
      const other = screen.getByText('Bia').closest('li')!;
      expect(within(other).getByText(t.principal('Passadeira'))).toBeInTheDocument();
      expect(within(other).queryByRole('list')).not.toBeInTheDocument();
    });
  });
});
