import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OccupationPicker from '../../components/catalog/OccupationPicker';
import { busca as t } from '../../copy/cliente/busca';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import AreaPage from '../../pages/AreaPage';
import Categories from '../../pages/Categories';
import CatalogSearch from '../../pages/prototype/CatalogSearch';
import { expectAccessibleScreen } from '../a11y/contract';

// Plan SC-02 and DD237: with the client journey's switch on, /search and /categorias answer services one by one, each
// one tap from its request; a phrase that asks for a ride gets the way there first; nothing found always has a way out.

const journey = vi.hoisted(() => ({ isNew: true }));
const rides = vi.hoisted(() => ({ open: false }));
/** Holds the catalogue and the search back, as a weak network does; null lets them come. */
const network = vi.hoisted(() => ({ wait: null as Promise<void> | null }));
// The app is always inside AuthProvider; here it is a visitor
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('../../lib/useJourney', () => ({ useJourney: () => ({ isNew: journey.isNew, ready: true }) }));
// The rides are part of the site here (surface_rides); what the site is without them is in test/web/sem-mobilidade.test.tsx
vi.mock('../../lib/useRidesShown', () => ({ useRidesShown: () => ({ shown: true, loading: false }) }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../services/rideInterest', () => ({ rideNetworkOpen: () => Promise.resolve(rides.open) }));
vi.mock('../../catalog/lexicalLoader', async importOriginal => {
  const original = await importOriginal<typeof import('../../catalog/lexicalLoader')>();
  return {
    loadedLexicalEngine: () => (network.wait ? undefined : original.loadedLexicalEngine()),
    loadLexicalEngine: () => (network.wait ?? Promise.resolve()).then(original.loadLexicalEngine),
  };
});

/** Beside every screen: where the person arrived, what came along outside the address, and the way back. */
const Arrived = () => {
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="arrived">{`${pathname}${search} ${JSON.stringify(state)}`}</p>
      <button onClick={() => navigate(-1)}>Voltar</button>
    </>
  );
};

const renderAt = (entry: string | { pathname: string; state: unknown }) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/search" element={<CatalogSearch />} />
        <Route path="/categorias" element={<Categories />} />
        <Route path="/categorias/:slug" element={<AreaPage />} />
        <Route path="*" element={null} />
      </Routes>
      <Arrived />
    </MemoryRouter>,
  );
const renderSearch = (query: string) => renderAt(`/search?q=${encodeURIComponent(query)}`);

const answers = () => screen.findByRole('list', { name: t.found });
const names = async () => within(await answers()).getAllByRole('link').map(link => link.textContent);

beforeEach(() => {
  journey.isNew = true;
  rides.open = false;
  network.wait = null;
  localStorage.clear();
  sessionStorage.clear();
  forgetRideNetwork();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('/search with the new search on', () => {
  it('understands a lay phrase and takes it to the request, outside the address', async () => {
    renderSearch('minha pia está vazando');
    const service = await screen.findByRole('link', { name: 'Encanador' });
    expect(service).toHaveAttribute('href', '/pedido?servico=encanador');
    expect(screen.getByRole('heading', { level: 2, name: 'Você quis dizer:' })).toBeInTheDocument();
    expectAccessibleScreen();
    await userEvent.click(service);
    expect(screen.getByTestId('arrived')).toHaveTextContent('/pedido?servico=encanador {"frase":"minha pia está vazando"}');
  });

  it('answers the words that came from the Home, which are not in the address', async () => {
    renderAt({ pathname: '/search', state: { frase: 'minha pia está vazando' } });
    expect((await names())[0]).toBe('Encanador');
    expect(screen.getByRole('heading', { level: 1, name: 'Resultados para "minha pia está vazando"' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('minha pia está vazando');
  });

  it('keeps the words of a new search out of the address', async () => {
    renderSearch('limpeza');
    const field = screen.getByRole('searchbox');
    await userEvent.clear(field);
    await userEvent.type(field, 'pintar{Enter}');
    expect(screen.getByRole('heading', { level: 1, name: 'Resultados para "pintar"' })).toBeInTheDocument();
    expect(screen.getByTestId('arrived')).toHaveTextContent('/search {"frase":"pintar"}');
  });

  it('shows 3 services and no count, then more of them, and at the end the way to all', async () => {
    const user = userEvent.setup();
    renderSearch('limpeza');
    expect(await names()).toEqual(['Diarista', 'Limpeza pós-obra', 'Limpeza de estofados']);
    expect(document.body).not.toHaveTextContent(/resultados? encontrados?/);
    expect(screen.getByRole('status')).toHaveTextContent('Você quis dizer: Diarista, Limpeza pós-obra, Limpeza de estofados.');
    expect(screen.queryByRole('link', { name: t.all })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver mais' }));
    const more = within(await answers()).getAllByRole('link');
    expect(more).toHaveLength(13);
    expect(more[3]).toHaveFocus();
    while (screen.queryByRole('button', { name: 'Ver mais' })) await user.click(screen.getByRole('button', { name: 'Ver mais' }));
    await user.click(screen.getByRole('link', { name: t.all }));
    expect(screen.getByRole('heading', { level: 1, name: 'Todos os serviços' })).toBeInTheDocument();
  });

  it('starts again from 3 services on a new search, with the focus on the new title', async () => {
    const user = userEvent.setup();
    renderSearch('limpeza');
    await answers();
    await user.click(screen.getByRole('button', { name: 'Ver mais' }));
    const field = screen.getByRole('searchbox');
    await user.clear(field);
    await user.type(field, 'pintar{Enter}');
    const title = await screen.findByRole('heading', { level: 1, name: 'Resultados para "pintar"' });
    expect(title).toHaveFocus();
    expect((await names())).toHaveLength(3);
  });

  it('has two ways out when nothing is found: a person first, then every service', async () => {
    vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '+55 11 90000-0000');
    renderSearch('xyzzy');
    const answer = (await screen.findByText(t.empty.title('xyzzy'))).parentElement!;
    const [person, all] = within(answer).getAllByRole('link');
    expect(person).toHaveAccessibleName(/Falar com uma pessoa/);
    expect(person.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5511900000000\?text=/);
    expect(decodeURIComponent(person.getAttribute('href')!)).toContain('xyzzy');
    expect(all).toHaveAccessibleName('Ver todos os serviços');
    expect(all).toHaveAttribute('href', '/categorias');
    // It led to the same refusal: a request cannot be sent without a service
    expect(screen.queryByText(/Conte com suas palavras/)).not.toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('leaves out "Falar com uma pessoa" when no number is configured', async () => {
    vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '');
    renderSearch('xyzzy');
    expect(await screen.findByRole('link', { name: 'Ver todos os serviços' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Falar com uma pessoa/ })).not.toBeInTheDocument();
  });

  it('says that it is looking until the search arrives, never that nothing was found', async () => {
    let arrive: () => void = () => undefined;
    network.wait = new Promise(resolve => { arrive = resolve; });
    renderSearch('fachina');
    expect(screen.getByRole('status')).toHaveTextContent('Procurando…');
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
    await act(async () => arrive());
    expect((await names())[0]).toBe('Diarista');
  });

  it('answers by name when the search does not arrive', async () => {
    network.wait = Promise.reject(new Error('offline'));
    renderSearch('encanador');
    expect((await names())[0]).toBe('Encanador');
  });

  it('says that it did not load, instead of "Não achamos", when the name alone says nothing', async () => {
    network.wait = Promise.reject(new Error('offline'));
    renderSearch('minha pia está vazando');
    expect(await screen.findByRole('alert')).toHaveTextContent(t.offline);
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
    expectAccessibleScreen();

    // Still without internet: the button says that it is trying, and the notice stays
    let refuse: (error: Error) => void = () => undefined;
    network.wait = new Promise((_resolve, reject) => { refuse = reject; });
    await userEvent.click(screen.getByRole('button', { name: t.retry }));
    expect(screen.getByRole('button', { name: t.searching })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(t.offline);
    await act(async () => refuse(new Error('offline')));
    expect(screen.getByRole('button', { name: t.retry })).toBeEnabled();
  });

  it('opens the page again at the second try: some browsers keep the failure of a file', async () => {
    const reload = vi.fn();
    const original = window.location;
    network.wait = Promise.reject(new Error('offline'));
    renderSearch('minha pia está vazando');
    await userEvent.click(await screen.findByRole('button', { name: t.retry }));
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } });
    try {
      await userEvent.click(await screen.findByRole('button', { name: t.retry }));
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });
});

describe('a phrase that asks for a ride', () => {
  it.each(['táxi', 'uber', 'corrida', 'preciso ir no hospital'])('puts the way there before the services for "%s", without sending the words', async text => {
    renderSearch(text);
    const ride = await screen.findByRole('link', { name: /Ainda não temos motoristas/ });
    expect(ride).toHaveAttribute('href', '/corridas');
    const services = screen.queryByRole('list', { name: t.found });
    if (services) {
      expect(ride.compareDocumentPosition(services) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(services).queryByRole('link', { name: 'Motorista de aplicativo' })).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
  });

  it('is told to who does not see it, and keeps a way out when no service comes along', async () => {
    renderSearch('carona');
    expect(within(await screen.findByRole('status')).getByRole('link', { name: /Ainda não temos motoristas/ })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: t.found })).not.toBeInTheDocument();
    expectAccessibleScreen();
    await userEvent.click(screen.getByRole('link', { name: 'Ver todos os serviços' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Todos os serviços' })).toBeInTheDocument();
  });

  it('offers the ride when the network is open', async () => {
    rides.open = true;
    renderSearch('uber');
    expect(await screen.findByRole('link', { name: /^Pedir uma corrida/ })).toHaveAttribute('href', '/corridas');
  });
});

it('a search for a job leads to the work door, with the list of services below', async () => {
  renderSearch('vaga de diarista');
  const work = await screen.findByRole('link', { name: 'Quero trabalhar' });
  expect(work).toHaveAttribute('href', '/para-profissionais');
  expect(screen.queryByRole('link', { name: 'Diarista' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: t.all })).toHaveAttribute('href', '/categorias');
  expectAccessibleScreen();
});

describe('/categorias with the new search on', () => {
  const type = async (text: string) => {
    const user = userEvent.setup();
    renderAt('/categorias');
    await user.type(screen.getByRole('searchbox', { name: 'Procure um serviço ou profissão' }), text);
    return user;
  };
  const group = () => screen.queryByText('Casa e reformas');

  it.each([
    ['minha pia está vazando', 'encanador'],
    ['faxinera', 'diarista'],
    ['limpar apartamento', 'diarista'],
    ['torneira pingando', 'encanador'],
  ])('understands "%s" as the Home does, one tap from the request', async (text, slug) => {
    const user = await type(text);
    await waitFor(async () => expect(within(await answers()).getAllByRole('link')[0]).toHaveAttribute('href', `/pedido?servico=${slug}`));
    expectAccessibleScreen();
    await user.click(within(await answers()).getAllByRole('link')[0]);
    expect(screen.getByTestId('arrived')).toHaveTextContent(`/pedido?servico=${slug} {"frase":"${text}"}`);
  });

  it('finds what had been typed, and its answers, on the way back from the request', async () => {
    const user = await type('torneira pingando');
    await user.click((await screen.findAllByRole('link', { name: 'Encanador' }))[0]);
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('searchbox')).toHaveValue('torneira pingando');
    expect((await names())[0]).toBe('Encanador');
  });

  it('answers by itself the words it finds in the field when it opens again', async () => {
    renderAt({ pathname: '/categorias', state: { busca: 'torneira pingando' } });
    expect((await names())[0]).toBe('Encanador');
  });

  it('finds the words also on the way back from an area of the list', async () => {
    const user = await type('xyzzy');
    await screen.findByText(t.empty.title('xyzzy'));
    await user.click(group()!);
    await user.click(screen.getByRole('link', { name: /Limpeza e conservação/ }));
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('searchbox')).toHaveValue('xyzzy');
  });

  it('keeps the kind of service of the address with the words', async () => {
    const user = userEvent.setup();
    renderAt('/categorias?categoria=saude');
    await user.type(screen.getByRole('searchbox', { name: 'Procure um serviço ou profissão' }), 'encanador');
    await user.click(within(await answers()).getAllByRole('link')[0]);
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByTestId('arrived')).toHaveTextContent('/categorias?categoria=saude {"busca":"encanador"}');
  });

  it('keeps the list under a refusal, and the words go with the area chosen there', async () => {
    const user = await type('xyzzy');
    expect(await screen.findByText(t.empty.title('xyzzy'))).toBeInTheDocument();
    expect(screen.getByText('Escolha na lista abaixo.')).toBeInTheDocument();
    // The page is the list: a link to it would do nothing
    expect(screen.queryByRole('link', { name: t.all })).not.toBeInTheDocument();
    await user.click(group()!);
    await user.click(screen.getByRole('link', { name: /Limpeza e conservação/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Limpeza e conservação' })).toBeInTheDocument();
    await user.click(screen.getByText('Faxina residencial'));
    await user.click(screen.getByRole('link', { name: 'Diarista' }));
    expect(screen.getByTestId('arrived')).toHaveTextContent('/pedido?servico=diarista {"frase":"xyzzy"}');
  });

  it('does not refuse half a phrase', async () => {
    await type('preciso de uma');
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
    expect(group()).toBeInTheDocument();
  });

  it('goes back to the whole list from the answers', async () => {
    const user = await type('encanador');
    await answers();
    expect(group()).not.toBeInTheDocument();
    while (screen.queryByRole('button', { name: 'Ver mais' })) await user.click(screen.getByRole('button', { name: 'Ver mais' }));
    await user.click(screen.getByRole('button', { name: t.all }));
    expect(group()).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });
});

describe('with the switch off', () => {
  beforeEach(() => {
    journey.isNew = false;
  });

  it('/search opens the page about the service', async () => {
    renderSearch('encanador');
    expect((await screen.findAllByRole('link', { name: /Encanador/ }))[0]).toHaveAttribute('href', '/servicos/encanador');
  });

  it('/search keeps the old search and its old message', async () => {
    renderSearch('xyzzy');
    expect(await screen.findByText(/Nenhum serviço encontrado para "xyzzy"/)).toBeInTheDocument();
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
  });

  it('/categorias and the area page open the page about the service', async () => {
    const { unmount } = renderAt('/categorias');
    await userEvent.type(screen.getByRole('searchbox'), 'encanador');
    expect((await screen.findAllByRole('link', { name: /Encanador/ }))[0]).toHaveAttribute('href', '/servicos/encanador');
    await userEvent.clear(screen.getByRole('searchbox'));
    await userEvent.type(screen.getByRole('searchbox'), 'xyzzy');
    expect(screen.getByText('Nada encontrado para "xyzzy". Tente outra palavra.')).toBeInTheDocument();
    unmount();
    renderAt('/categorias/limpeza');
    expect(document.querySelector('a[href="/servicos/diarista"]')).toBeInTheDocument();
    expect(document.querySelector('a[href^="/pedido"]')).not.toBeInTheDocument();
  });
});

describe('OccupationPicker with the new search on', () => {
  const renderPicker = (props: Partial<React.ComponentProps<typeof OccupationPicker>> = {}) => {
    const onSelect = vi.fn();
    render(
      <MemoryRouter>
        <OccupationPicker id="busca" label="O que você precisa?" onSelect={onSelect} {...props} />
      </MemoryRouter>,
    );
    return { onSelect, field: screen.getByLabelText('O que você precisa?') };
  };

  it('finds the service of a lay phrase after the first focus', async () => {
    const { field, onSelect } = renderPicker();
    await userEvent.click(field);
    await userEvent.type(field, 'limpar a casa');
    await userEvent.click(await screen.findByRole('button', { name: 'Diarista' }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ slug: 'diarista' }));
  });

  it('hands the words to the old request form when nothing is found', async () => {
    const onDescribe = vi.fn();
    const { field } = renderPicker({ onDescribe });
    await userEvent.click(field);
    await userEvent.type(field, 'xyzzy');
    await userEvent.click(await screen.findByRole('button', { name: /Conte com suas palavras/ }));
    expect(onDescribe).toHaveBeenCalledWith('xyzzy');
    await waitFor(() => expect(field).toHaveValue(''));
  });

  it('does not offer it where nobody would keep the words', async () => {
    const { field } = renderPicker();
    await userEvent.click(field);
    await userEvent.type(field, 'xyzzy');
    expect(await screen.findByText(t.empty.title('xyzzy'))).toBeInTheDocument();
    expect(screen.queryByText(/Conte com suas palavras/)).not.toBeInTheDocument();
  });

  it('gives a professional no client exits and no ride shortcut', async () => {
    const { field } = renderPicker({ audience: 'profissional' });
    await userEvent.click(field);
    await userEvent.type(field, 'xyzzy');
    expect(await screen.findByText(/Nenhum serviço encontrado/)).toBeInTheDocument();
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, 'uber');
    // It is what she does, not where she wants to go
    expect(await screen.findByRole('button', { name: 'Motorista de aplicativo' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /corrida/i })).not.toBeInTheDocument();
  });
});
