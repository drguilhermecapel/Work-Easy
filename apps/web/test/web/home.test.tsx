import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { readRideDraft } from '../../lib/rideDraft';
import { expectAccessibleScreen } from '../a11y/contract';

const auth = vi.hoisted(() => ({ mode: 'backend', session: null as object | null }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ mode: auth.mode, session: auth.session }) }));
const network = vi.hoisted(() => ({ open: vi.fn<() => Promise<boolean>>() }));
vi.mock('../../services/rideInterest', () => ({ rideNetworkOpen: network.open }));

const { default: Home } = await import('../../pages/HomeAntiga');

const Where = () => {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
};
const renderHome = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
const where = () => screen.getByTestId('where').textContent;
const geolocation = { getCurrentPosition: vi.fn(), watchPosition: vi.fn(), clearWatch: vi.fn() };

beforeEach(() => {
  auth.mode = 'backend';
  auth.session = null;
  vi.clearAllMocks();
  network.open.mockResolvedValue(true);
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation });
});

describe('Home · entrada de corrida', () => {
  it('fica depois da busca de serviços, com campo rotulado, e não pede a localização ao abrir', async () => {
    renderHome();
    const service = screen.getByRole('combobox', { name: 'O que você precisa?' });
    const ride = await screen.findByRole('textbox', { name: 'Para onde?' });
    // The hero is white text: the field names its own dark colour, or what is typed is white on white.
    expect(ride.className).toMatch(/\btext-gray-900\b/);
    expect(service.compareDocumentPosition(ride) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ride).toHaveAttribute('maxlength', '120');
    expect(ride).toHaveAttribute('placeholder');
    expect(screen.getAllByRole('button', { name: 'Ver opções de corrida' })).toHaveLength(1);
    expect(screen.queryByRole('link', { name: /corrida/i })).toBeNull();
    // The place is the served area, a fixed sentence: no permission prompt on load, nothing that differs from a first render
    expect(screen.getByText('Serviços em São Paulo e região metropolitana')).toBeVisible();
    expect(screen.queryByText('São Paulo, SP')).toBeNull();
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    expectAccessibleScreen();
  });

  it('leva o destino para /corridas sem expor o texto no endereço do navegador', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.type(await screen.findByRole('textbox', { name: 'Para onde?' }), '  Av. Paulista, 1000 & Sé  ');
    await user.click(screen.getByRole('button', { name: 'Ver opções de corrida' }));
    expect(where()).toMatch(/^\/corridas\?retomar=[0-9a-f-]{36}$/);
    expect(readRideDraft(new URL(where()!, 'https://x.invalid').searchParams.get('retomar'))?.text.destination).toBe('Av. Paulista, 1000 & Sé');
  });

  it('sem destino, vai para /corridas (também com Enter e só espaços)', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.type(await screen.findByRole('textbox', { name: 'Para onde?' }), '   {Enter}');
    expect(where()).toBe('/corridas');
  });

  it('no modo demonstração é um link para o ensaio, sem campo de destino que o ensaio não usaria', async () => {
    auth.mode = 'demo';
    const user = userEvent.setup();
    renderHome();
    expect(screen.queryByRole('textbox', { name: 'Para onde?' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ver opções de corrida' })).toBeNull();
    expect(network.open).not.toHaveBeenCalled();
    await user.click(screen.getByRole('link', { name: 'Planejar uma corrida' }));
    expect(where()).toBe('/corridas');
  });

  const closed: Array<[string, () => Promise<boolean>]> = [
    ['a rede está fechada', () => Promise.resolve(false)],
    ['o servidor ainda não respondeu', () => new Promise<boolean>(() => undefined)],
    ['a consulta falha', () => Promise.reject(new Error('sem rede'))],
  ];
  it.each(closed)('quando %s, oferece dirigir em vez de pedir o destino', async (_, answer) => {
    network.open.mockImplementation(answer);
    renderHome();
    // The question to the server was made, and its answer reached the page
    await waitFor(() => expect(network.open).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(screen.queryByRole('textbox', { name: 'Para onde?' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ver opções de corrida' })).toBeNull();
    // Without an account the way to drive goes through the sign-in and comes back
    expect(screen.getByRole('link', { name: /Quero dirigir/ })).toHaveAttribute('href', '/entrar?next=%2Fmotorista');
    expectAccessibleScreen();
  });

  it('com conta, "Quero dirigir" abre direto o cadastro de motorista', async () => {
    auth.session = {};
    network.open.mockResolvedValue(false);
    renderHome();
    // The question to the server was made, and its answer reached the page
    await waitFor(() => expect(network.open).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(screen.getByRole('link', { name: /Quero dirigir/ })).toHaveAttribute('href', '/motorista');
  });
});

describe('Home · busca de serviços como combobox', () => {
  const setup = async (text = 'diar') => {
    const user = userEvent.setup();
    renderHome();
    const input = screen.getByRole('combobox', { name: 'O que você precisa?' });
    if (text) await user.type(input, text);
    return { user, input };
  };
  const options = () => within(screen.getByRole('listbox', { name: 'Sugestões' })).getAllByRole('option');

  it('começa fechado, com placeholder, e abre a lista ao digitar', async () => {
    const { user, input } = await setup('');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveAttribute('aria-autocomplete', 'list');
    expect(input.getAttribute('placeholder')).toBeTruthy();
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.type(input, 'diar');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('listbox', { name: 'Sugestões' });
    expect(input).toHaveAttribute('aria-controls', list.id);
    expect(options().length).toBeGreaterThan(0);
    for (const option of options()) expect(option).toHaveAttribute('aria-selected', 'false');
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(input).toHaveFocus();
    expectAccessibleScreen();
  });

  it('percorre as opções com as setas, dando a volta, sem tirar o foco do campo', async () => {
    const { user, input } = await setup();
    const all = options();
    await user.keyboard('{ArrowDown}');
    expect(input).toHaveAttribute('aria-activedescendant', all[0].id);
    expect(all[0]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowUp}');
    expect(input).toHaveAttribute('aria-activedescendant', all[all.length - 1].id);
    expect(all[0]).toHaveAttribute('aria-selected', 'false');
    await user.keyboard('{ArrowDown}');
    expect(input).toHaveAttribute('aria-activedescendant', all[0].id);
    expect(input).toHaveFocus();
    expect(input).toHaveValue('diar');
  });

  it('agrupa variações e abre a família pelo teclado', async () => {
    const { user } = await setup('ar condicionado');
    expect(options()[0]).toHaveTextContent('Ar-condicionado');
    expect(options()[0]).toHaveTextContent('4 opções');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(where()).toBe('/categorias/eletricista?grupo=Ar-condicionado');
  });

  it('Enter na opção ativa abre o serviço, como o clique na sugestão', async () => {
    const { user } = await setup();
    const first = options()[0];
    const href = first.getAttribute('href');
    expect(href).toMatch(/^\/servicos\//);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(where()).toBe(href);
  });

  it('o clique na sugestão continua levando ao serviço', async () => {
    const { user } = await setup();
    const first = options()[0];
    const href = first.getAttribute('href');
    await user.click(first);
    expect(where()).toBe(href);
  });

  it('Enter sem opção ativa envia a busca, como antes', async () => {
    const { user } = await setup();
    await user.keyboard('{Enter}');
    expect(where()).toBe('/search?q=diar');
  });

  it('Escape fecha a lista e mantém o texto; a seta para baixo reabre', async () => {
    const { user, input } = await setup();
    await user.keyboard('{ArrowDown}{Escape}');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input).toHaveValue('diar');
    await user.keyboard('{ArrowDown}');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', options()[0].id);
  });

  it('fecha a lista quando o foco sai do campo', async () => {
    const { user, input } = await setup();
    await user.tab();
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
