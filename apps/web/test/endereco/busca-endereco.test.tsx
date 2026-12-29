import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { busca as t } from '../../copy/endereco/busca';
import { LOCATION_MESSAGES } from '../../platform/geolocation';
import type { AddressPoint } from '../../services/addressSearch';
import { expectAccessibleScreen } from '../a11y/contract';

// Plan CP-02: one address field, with the switches of decision 18.
const mocks = vi.hoisted(() => ({
  search: vi.fn(),
  reverse: vi.fn(),
  locate: vi.fn(),
  local: vi.fn(),
  near: vi.fn(),
  saved: vi.fn(),
}));

vi.mock('../../services/addressSearch', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/addressSearch')>()),
  searchAddresses: mocks.search,
  reverseAddress: mocks.reverse,
}));
vi.mock('../../platform/geolocation', async importOriginal => ({ ...(await importOriginal<typeof import('../../platform/geolocation')>()), locate: mocks.locate }));
vi.mock('../../lib/rideStreetIndex', () => ({ searchLocalStreets: mocks.local, nearestStreet: mocks.near }));
vi.mock('../../services/rideLocalMap', () => ({ listMyRidePlaces: mocks.saved }));

const { default: AddressSearch } = await import('../../components/address/AddressSearch');

const on = { autosearch: true, reverse: true, guest: false };
const off = { autosearch: false, reverse: false, guest: false };
const rua = (label: string, extra: Partial<AddressPoint> = {}): AddressPoint => ({ label, context: 'Vila Mariana, São Paulo', lat: -23.59, lng: -46.64, ...extra });

function Field({ flags = on, signedIn = true, onLogin, onMap, seen }: {
  flags?: typeof on; signedIn?: boolean; onLogin?: () => void; onMap?: () => void; seen?: (p: AddressPoint | null) => void;
}) {
  const [value, setValue] = useState<AddressPoint | null>(null);
  return <AddressSearch label="Destino" value={value} signedIn={signedIn} flags={flags} onLogin={onLogin} onMap={onMap}
    onChange={point => { setValue(point); seen?.(point); }} />;
}

const field = () => screen.getByRole('combobox', { name: 'Destino' });

beforeEach(() => {
  mocks.search.mockReset().mockResolvedValue({ places: [], capped: false });
  mocks.reverse.mockReset().mockResolvedValue(null);
  mocks.locate.mockReset().mockResolvedValue({ coords: { lat: -23.5901, lng: -46.6402 } });
  mocks.local.mockReset().mockResolvedValue([]);
  mocks.near.mockReset().mockResolvedValue(null);
  mocks.saved.mockReset().mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

describe('single address field (plan CP-02)', () => {
  it('with autosearch, an address with number becomes a suggestion without tapping "Buscar"', async () => {
    mocks.search.mockResolvedValue({ places: [rua('Rua Domingos de Morais, 2564')], capped: false });
    const seen = vi.fn();
    render(<Field seen={seen} />);
    await userEvent.type(field(), 'Rua Domingos de Morais 2564');
    const option = await screen.findByRole('option', { name: /Rua Domingos de Morais, 2564 — Vila Mariana/ }, { timeout: 2000 });
    expect(screen.queryByRole('button', { name: t.buscarMais })).not.toBeInTheDocument();
    expect(mocks.search).toHaveBeenCalledTimes(1);
    expect(mocks.search).toHaveBeenCalledWith('Rua Domingos de Morais 2564', undefined);
    await userEvent.click(option);
    expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ label: 'Rua Domingos de Morais, 2564' }));
    expect(screen.getByText('Rua Domingos de Morais, 2564 — Vila Mariana')).toBeInTheDocument();
  });

  it('without autosearch, the provider is asked only on the tap or Enter', async () => {
    render(<Field flags={off} />);
    await userEvent.type(field(), 'Rua Sena Madureira');
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(mocks.search).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: t.buscarMais }));
    await waitFor(() => expect(mocks.search).toHaveBeenCalledTimes(1));
    await userEvent.type(field(), '{Enter}');
    expect(screen.getByText(t.nada)).toBeInTheDocument();
  });

  it('a visitor without the guest switch never reaches the provider and is offered to sign in', async () => {
    const onLogin = vi.fn();
    render(<Field signedIn={false} onLogin={onLogin} />);
    await userEvent.type(field(), 'Rua Sena Madureira');
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(mocks.search).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: t.entrarParaBuscar }));
    expect(onLogin).toHaveBeenCalled();
  });

  it('a visitor with the guest switch searches; the daily cap asks for an account', async () => {
    mocks.search.mockResolvedValue({ places: [], capped: true });
    render(<Field signedIn={false} flags={{ ...on, guest: true }} onLogin={() => undefined} />);
    await userEvent.type(field(), 'Rua Sena Madureira');
    expect(await screen.findByText(t.limiteHoje, undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(mocks.search).toHaveBeenCalledTimes(1);
  });

  it('a street without number asks "Qual o número?" and keeps the answer', async () => {
    mocks.local.mockResolvedValue([rua('Rua Sena Madureira', { approximate: true })]);
    const seen = vi.fn();
    render(<Field flags={off} seen={seen} />);
    await userEvent.type(field(), 'Sena');
    await userEvent.click(await screen.findByRole('option', { name: /Rua Sena Madureira/ }));
    const number = screen.getByLabelText(t.qualNumero);
    // Without a number, the button says what is missing instead of being off
    await userEvent.click(screen.getByRole('button', { name: t.usarNumero }));
    expect(screen.getByRole('alert')).toHaveTextContent(t.faltaNumero);
    expect(number).toHaveFocus();
    await userEvent.type(number, '1500');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    mocks.search.mockResolvedValue({ places: [rua('Rua Sena Madureira, 1500')], capped: false });
    await userEvent.click(screen.getByRole('button', { name: t.usarNumero }));
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ label: 'Rua Sena Madureira, 1500' })));
    expect(mocks.search).toHaveBeenCalledWith('Rua Sena Madureira, 1500', expect.anything());
  });

  it('"Usar minha posição" names the street once with the reverse switch, and never shows degrees', async () => {
    mocks.reverse.mockResolvedValue(rua('Rua Pedro de Toledo, 980'));
    const seen = vi.fn();
    const { container } = render(<Field seen={seen} />);
    await userEvent.click(screen.getByRole('button', { name: t.usarPosicao }));
    expect(await screen.findByText('Rua Pedro de Toledo, perto do 980 — Vila Mariana')).toBeInTheDocument();
    expect(mocks.reverse).toHaveBeenCalledTimes(1);
    expect(screen.getByText(t.aproximado)).toBeInTheDocument();
    expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ lat: -23.5901, lng: -46.6402, approximate: true }));
    expect(container.textContent).not.toMatch(/-?23[.,]\d|46[.,]\d|latitude|longitude/i);
  });

  it('without the reverse switch, the position stays "Minha posição" and nothing is asked', async () => {
    render(<Field flags={off} />);
    await userEvent.click(screen.getByRole('button', { name: t.usarPosicao }));
    expect(await screen.findByText(t.minhaPosicao)).toBeInTheDocument();
    expect(mocks.reverse).not.toHaveBeenCalled();
  });

  it('without the reverse switch, the street comes from the list of the app (O35)', async () => {
    mocks.near.mockResolvedValue({ label: 'Rua Pedro de Toledo', district: 'Saúde' });
    render(<Field flags={off} />);
    await userEvent.click(screen.getByRole('button', { name: t.usarPosicao }));
    expect(await screen.findByText('Perto da Rua Pedro de Toledo — Saúde')).toBeInTheDocument();
    expect(mocks.reverse).not.toHaveBeenCalled();
  });

  it.each([[undefined, t.bloqueada], [() => undefined, t.bloqueadaComMapa]])('says what to do when the position is blocked', async (onMap, words) => {
    mocks.locate.mockResolvedValue({ coords: null, error: LOCATION_MESSAGES.denied });
    render(<Field onMap={onMap} />);
    await userEvent.click(screen.getByRole('button', { name: t.usarPosicao }));
    expect(await screen.findByText(words)).toBeInTheDocument();
  });

  it.each([['Rua Sena Madureira 1500'], ['rua sena madureira, nº 1500 - Vila Mariana']])('does not ask again for the number already typed in "%s"', async typed => {
    mocks.local.mockResolvedValue([rua('Rua Sena Madureira', { approximate: true })]);
    const seen = vi.fn();
    render(<Field flags={off} seen={seen} signedIn={false} />);
    await userEvent.type(field(), typed);
    await userEvent.click(await screen.findByRole('option', { name: /Rua Sena Madureira/ }));
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ label: 'Rua Sena Madureira, 1500', approximate: true })));
    expect(screen.queryByLabelText(t.qualNumero)).not.toBeInTheDocument();
  });

  it.each([
    ['Avenida 9 de Julho 1500', 'Avenida Nove de Julho', '1500'], ['Rua 25 de Março 500', 'Rua Vinte e Cinco de Março', '500'],
    ['Rua 13 de Maio 100', 'Rua 13 de Maio', '100'], ['Rua 3 1500', 'Rua 3', '1500'], ['Rua Vergueiro 1000 apto 12', 'Rua Vergueiro', '1000'],
  ])('"%s" keeps the number of the house, not the one of the name', async (typed, street, number) => {
    mocks.local.mockResolvedValue([rua(street, { approximate: true })]);
    const seen = vi.fn();
    render(<Field flags={off} seen={seen} signedIn={false} />);
    await userEvent.type(field(), typed);
    await userEvent.click(await screen.findByRole('option', { name: new RegExp(street) }));
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ label: `${street}, ${number}` })));
  });

  it.each([['Praça 8 de Setembro', 'Praça Oito de Setembro', ''], ['Rua Vergueiro 1000 04101-000 20', 'Rua Vergueiro', '1000'], ['Rodovia Raposo Tavares km 15', 'Rodovia Raposo Tavares', ''],
    ['Avenida Paulista 01310 100', 'Avenida Paulista', ''], ['Parque Ibirapuera portão 3', 'Parque Ibirapuera', '']])('asks for the number of "%s"', async (typed, street, filled) => {
    mocks.local.mockResolvedValue([rua(street, { approximate: true })]);
    render(<Field flags={off} signedIn={false} />);
    await userEvent.type(field(), typed);
    await userEvent.click(await screen.findByRole('option', { name: new RegExp(street) }));
    expect(await screen.findByLabelText(t.qualNumero)).toHaveValue(filled);
  });

  it('keeps the exact address of the provider, also with a letter in the number', async () => {
    mocks.local.mockResolvedValue([rua('Rua Augusta', { approximate: true })]);
    mocks.search.mockResolvedValue({ places: [rua('Rua Augusta, 500-A', { lat: -23.55, lng: -46.65 })], capped: false });
    const seen = vi.fn();
    render(<Field flags={off} seen={seen} />);
    await userEvent.type(field(), 'Rua Augusta 500');
    await userEvent.click(await screen.findByRole('option', { name: /Rua Augusta/ }));
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ label: 'Rua Augusta, 500-A', lat: -23.55 })));
  });

  it('a position that arrives after the field left the screen changes nothing', async () => {
    let arrive: (at: unknown) => void = () => undefined;
    mocks.locate.mockReturnValue(new Promise(resolve => { arrive = resolve; }));
    const seen = vi.fn();
    const view = render(<Field flags={off} seen={seen} />);
    await userEvent.click(screen.getByRole('button', { name: t.usarPosicao }));
    view.unmount();
    seen.mockClear();
    await act(async () => arrive({ coords: { lat: -23.59, lng: -46.64 }, error: null }));
    expect(seen).not.toHaveBeenCalled();
  });

  it('says that nothing was found, and when the list itself did not come', async () => {
    const view = render(<Field flags={off} signedIn={false} />);
    await userEvent.type(field(), 'Rua Xyzzy');
    expect(await screen.findByText(t.nada, undefined, { timeout: 2000 })).toBeInTheDocument();
    view.unmount();
    mocks.local.mockRejectedValue(new Error('down'));
    render(<Field flags={off} signedIn={false} />);
    await userEvent.type(field(), 'Rua Sena');
    expect(await screen.findByText(t.semLista, undefined, { timeout: 2000 })).toBeInTheDocument();
  });

  it('"Alterar" clears the point, so an edited address never keeps the old one', async () => {
    const seen = vi.fn();
    render(<Field flags={off} seen={seen} />);
    await userEvent.click(screen.getByRole('button', { name: t.usarPosicao }));
    await userEvent.click(await screen.findByRole('button', { name: 'Alterar destino' }));
    expect(seen).toHaveBeenLastCalledWith(null);
    await waitFor(() => expect(field()).toHaveFocus());
    expect(field()).toHaveValue('');
  });

  it('shows Casa and Trabalho first when the field is empty', async () => {
    mocks.saved.mockResolvedValue([
      { id: '1', kind: 'favorite', tag: 'trabalho', point: rua('Avenida Paulista, 1000') },
      { id: '2', kind: 'recent', tag: null, point: rua('Rua Afonso Celso, 50') },
      { id: '3', kind: 'favorite', tag: 'casa', point: rua('Rua Loefgren, 10') },
    ]);
    render(<Field flags={off} />);
    act(() => field().focus());
    const options = await screen.findAllByRole('option');
    expect(options.map(o => o.textContent)).toEqual([
      'Casa: Rua Loefgren, 10',
      'Trabalho: Avenida Paulista, 1000',
      'Recente: Rua Afonso Celso, 50',
    ]);
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    expect(field()).toHaveAttribute('aria-activedescendant', options[0].id);
  });

  it('"Escolher no mapa" hands over to the caller', async () => {
    const onMap = vi.fn();
    render(<Field onMap={onMap} />);
    await userEvent.click(screen.getByRole('button', { name: t.noMapa }));
    expect(onMap).toHaveBeenCalled();
  });

  it('has no accessibility violations, with the message linked to the field', async () => {
    mocks.search.mockRejectedValue(new Error('down'));
    const { container } = render(<Field flags={off} />);
    await userEvent.type(field(), 'Rua Sena Madureira{Enter}');
    expect(await screen.findByText(t.falhou)).toBeInTheDocument();
    expect(field()).toHaveAttribute('aria-describedby', screen.getByText(t.falhou).id);
    expectAccessibleScreen(container);
  });
});
