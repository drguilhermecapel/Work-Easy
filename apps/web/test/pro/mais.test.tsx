import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, ok, providerRow, signInProvider, type ProFake } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
let journey: 'off' | 'opt_in';
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: journey } }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { features } = await import('../../config/features');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

// Plan QT-08: four tabs and "Mais". The ten tabs, with the switch off, are in painel.test.tsx.

let teams: unknown[];
beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  journey = 'opt_in';
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ trabalho: 'opt_in' }));
  teams = [];
  fake.reset();
  signInProvider(fake);
  fake.tables = baseTables({ provider: providerRow() });
  fake.rpcs.team_shifts_dashboard = () => ok({ teams, shifts: [] });
  fake.rpcs.has_care_access = () => ok(false);
  forgetRideNetwork();
  fake.rpcs.ride_network_open = () => ok(false);
});

const rows = () => {
  const main = screen.getByRole('heading', { name: 'Seu trabalho' }).closest('div') as HTMLElement;
  return within(main).getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')]);
};
// What is used every week comes first
const WORK = [['Quanto você cobra', '/pro/servicos'], ['Clientes', '/pro/clientes'], ['Cobranças', '/pro/cobrancas'], ['Orçamentos', '/pro/orcamentos']];
const DRIVE = ['Dirigir', '/motorista'];
const OTHER = [['Seu cadastro', '/pro/cadastro'], ['Minha conta', '/conta'], ['Preciso de um serviço', '/'], ['Ajuda', '/sac']];

describe('/pro/mais', () => {
  it('lists what left the tabs, without team shifts nor care for who does not use them', async () => {
    renderPro('/pro/mais');
    expect(await screen.findByRole('heading', { level: 1, name: 'Mais' })).toBeInTheDocument();
    await waitFor(() => expect(fake.rpcCalls.some(call => call.name === 'team_shifts_dashboard')).toBe(true));
    expect(rows()).toEqual([...WORK, ...OTHER]);
    expect(screen.queryByRole('link', { name: 'Mais' })).not.toBeInTheDocument();
    expectAccessibleScreen();
    // Without `min-h-*` a row would only be as tall as its text
    for (const link of screen.getAllByRole('listitem').flatMap(item => within(item).queryAllByRole('link'))) expect(link.className).toMatch(/min-h-1[14]/);
  });

  it('shows the team shifts to who is in a team', async () => {
    teams = [{ id: 't1' }];
    renderPro('/pro/mais');
    expect(await screen.findByRole('link', { name: 'Plantões de equipe' })).toHaveAttribute('href', '/plantoes');
  });

  it('keeps the page when the teams cannot be read', async () => {
    fake.rpcs.team_shifts_dashboard = () => ({ data: null, error: { message: 'offline' } });
    renderPro('/pro/mais');
    await screen.findByRole('heading', { name: 'Seu trabalho' });
    await waitFor(() => expect(fake.rpcCalls.some(call => call.name === 'team_shifts_dashboard')).toBe(true));
    expect(rows()).toEqual([...WORK, ...OTHER]);
  });

  it('offers to drive only while rides are taken', async () => {
    // The device remembers the last answer: a closed one takes the line away
    localStorage.setItem('we-corrida-aberta', '1');
    const closed = renderPro('/pro/mais');
    await waitFor(() => expect(fake.rpcCalls.some(call => call.name === 'ride_network_open')).toBe(true));
    await waitFor(() => expect(rows()).toEqual([...WORK, ...OTHER]));
    closed.unmount();
    forgetRideNetwork();
    fake.rpcs.ride_network_open = () => ok(true);
    renderPro('/pro/mais');
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Dirigir' })).toBeInTheDocument());
    expect(rows()).toEqual([...WORK, OTHER[0], OTHER[1], DRIVE, OTHER[2], OTHER[3]]);
  });

  it('goes back to the side of the client', async () => {
    renderPro('/pro/mais');
    await userEvent.click(await screen.findByRole('link', { name: 'Preciso de um serviço' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/');
    expect(localStorage.getItem('workeasy:papel')).toBe('cliente');
  });

  it('opens the WhatsApp of the team when there is a number', async () => {
    vi.spyOn(features, 'conciergeWhatsApp', 'get').mockReturnValue('5511900000000');
    renderPro('/pro/mais');
    expect(await screen.findByRole('link', { name: /Ajuda/ })).toHaveAttribute('href', expect.stringContaining('wa.me/5511900000000'));
  });
});

describe('tabs of the work area', () => {
  it('are four, with "Mais" at the top of every screen', async () => {
    renderPro('/pro/servicos');
    const nav = await screen.findByRole('navigation', { name: 'Ferramentas do profissional' });
    expect(within(nav).getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Início', '/pro'], ['Pedidos', '/pro/pedidos'], ['Agenda', '/pro/agenda'], ['Ganhos', '/pro/ganhos'],
    ]);
    expect(nav.querySelector('[aria-current]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Mais' })).toHaveAttribute('href', '/pro/mais');
  });

  it('keeps the ten tabs and no "Mais" with the switch off', async () => {
    journey = 'off';
    localStorage.clear();
    renderPro('/pro/servicos');
    // The simple screens are the default: the ten tabs come when the switch has been read
    await waitFor(() => expect(within(screen.getByRole('navigation', { name: 'Ferramentas do profissional' })).getAllByRole('link')).toHaveLength(10));
    expect(screen.queryByRole('link', { name: 'Mais' })).not.toBeInTheDocument();
  });
});
