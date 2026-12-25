import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OccupationPicker from '../../components/catalog/OccupationPicker';
import CatalogSearch from '../../pages/prototype/CatalogSearch';
import { readRequestDraft } from '../../lib/requestDraft';

// Plan SC-02: with the client journey's switch on, /search and the occupation picker use the lexical search;
// a transport word offers the ride shortcut and a search with no result always shows its exits.

const journey = vi.hoisted(() => ({ isNew: true }));
// The app is always inside AuthProvider; here it is a visitor
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('../../lib/useJourney', () => ({ useJourney: () => ({ isNew: journey.isNew, ready: true }) }));

const renderSearch = (query: string) =>
  render(
    <MemoryRouter initialEntries={[`/search?q=${encodeURIComponent(query)}`]}>
      <Routes>
        <Route path="/search" element={<CatalogSearch />} />
        <Route path="/pedido" element={<h1>Tela do pedido</h1>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  journey.isNew = true;
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('/search with the new search on', () => {
  it('understands a lay phrase', async () => {
    renderSearch('minha pia está vazando');
    // One tap from the answer to the request, with the service already chosen
    expect(await screen.findByRole('link', { name: /Encanador/ })).toHaveAttribute('href', '/pedido?servico=encanador');
    expect(screen.queryByText(/Conte com suas palavras/)).not.toBeInTheDocument();
  });

  it('shows the three exits when nothing is found, and keeps the words for the request', async () => {
    vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '+55 11 90000-0000');
    renderSearch('xyzzy');
    const describe = await screen.findByRole('link', { name: /Conte com suas palavras/ });
    expect(describe).toHaveAttribute('href', '/pedido');
    expect(screen.getByRole('link', { name: /Ver todos os serviços/ })).toHaveAttribute('href', '/categorias');
    const person = screen.getByRole('link', { name: /Falar com uma pessoa/ });
    expect(person.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5511900000000\?text=/);
    expect(decodeURIComponent(person.getAttribute('href')!)).toContain('xyzzy');
    await userEvent.click(describe);
    expect(await screen.findByRole('heading', { name: 'Tela do pedido' })).toBeInTheDocument();
    expect(readRequestDraft().description).toBe('xyzzy');
  });

  it('leaves out "Falar com uma pessoa" when no number is configured', async () => {
    vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '');
    renderSearch('xyzzy');
    expect(await screen.findByRole('link', { name: /Conte com suas palavras/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Falar com uma pessoa/ })).not.toBeInTheDocument();
  });

  it.each(['táxi', 'uber', 'corrida'])('offers the ride shortcut for "%s", without sending the words as a destination', async (word) => {
    renderSearch(word);
    const ride = await screen.findByRole('link', { name: /Pedir uma corrida/ });
    expect(ride).toHaveAttribute('href', '/corridas');
  });
});

describe('/search with the switch off', () => {
  it('opens the page about the service', async () => {
    journey.isNew = false;
    renderSearch('encanador');
    expect((await screen.findAllByRole('link', { name: /Encanador/ }))[0]).toHaveAttribute('href', '/servicos/encanador');
  });

  it('keeps the old search and its old message', async () => {
    journey.isNew = false;
    renderSearch('xyzzy');
    expect(await screen.findByText(/Nenhum serviço encontrado para "xyzzy"/)).toBeInTheDocument();
    expect(screen.queryByText(/Conte com suas palavras/)).not.toBeInTheDocument();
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

  it('hands the words to the request screen when nothing is found', async () => {
    const onDescribe = vi.fn();
    const { field } = renderPicker({ onDescribe });
    await userEvent.click(field);
    await userEvent.type(field, 'xyzzy');
    await userEvent.click(await screen.findByRole('button', { name: /Conte com suas palavras/ }));
    expect(onDescribe).toHaveBeenCalledWith('xyzzy');
    await waitFor(() => expect(field).toHaveValue(''));
  });

  it('gives a professional no client exits and no ride shortcut', async () => {
    const { field } = renderPicker({ audience: 'profissional' });
    await userEvent.click(field);
    await userEvent.type(field, 'xyzzy');
    expect(await screen.findByText(/Nenhum serviço encontrado/)).toBeInTheDocument();
    expect(screen.queryByText(/Conte com suas palavras/)).not.toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, 'uber');
    expect(screen.queryByRole('link', { name: /Pedir uma corrida/ })).not.toBeInTheDocument();
  });
});
