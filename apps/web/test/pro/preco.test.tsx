import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { naHora } from '../../copy/cliente/naHora';
import { preco as t } from '../../copy/trabalho/preco';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, isEq, occupationRow, ok, policyRow, providerRow, ruleError, signInProvider, type ProFake, type TableCall } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const { refreshPublicSettings } = await import('../../config/features');
const fake = supabase as unknown as ProFake;

// "Quanto você cobra?": one number and how it is charged; what else the old form asked is under "Mais opções".

type Row = Record<string, unknown>;
const service = (overrides: Row = {}) => ({
  id: 's-1', provider_id: 'prov-1', occupation_slug: 'diarista', title: 'Faxina completa', description: 'Casa de até 3 quartos',
  price_min_cents: 15000, price_max_cents: 20000, unit: 'dia', duration_minutes: 75, active: true, instant_booking: false, ...overrides,
});
const UNITS: Record<string, string[]> = { diarista: ['hora', 'dia', 'servico'], pintor: ['m2', 'servico'], cuidador: ['mes'] };

let services: Row[];
let occupations: Row[];
let provider: Row;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fake.reset();
  signInProvider(fake);
  services = [];
  occupations = [occupationRow('diarista')];
  provider = providerRow();
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    providers: () => ok(provider),
    provider_occupations: () => ok(occupations),
    occupation_policies: () => ok(Object.entries(UNITS).map(([slug, price_units]) => policyRow(slug, { price_units }))),
    services: (call: TableCall) => {
      if (call.op === 'insert') {
        const row = service({ id: `s-${services.length + 1}`, ...(call.payload as object) });
        services = [...services, row];
        return ok(row);
      }
      if (call.op === 'update') {
        services = services.map(item => (isEq(call, 'id', item.id) ? { ...item, ...(call.payload as object) } : item));
        return ok(services.find(item => isEq(call, 'id', item.id)) ?? null);
      }
      if (call.op === 'delete') {
        services = services.filter(item => !isEq(call, 'id', item.id));
        return ok(null);
      }
      return ok(services);
    },
  };
});

const priceField = () => screen.getByLabelText('Seu preço (R$)');
const save = () => screen.getByRole('button', { name: 'Salvar o preço' });
const inserts = () => fake.tableCalls.filter(call => call.table === 'services' && call.op === 'insert').map(call => call.payload);
const updates = () => fake.tableCalls.filter(call => call.table === 'services' && call.op === 'update').map(call => call.payload);

describe('the first price', () => {
  it('is one number: the unit is chosen, the occupation is the name, and the screen says it was saved', async () => {
    renderPro('/pro/servicos');
    expect(await screen.findByRole('heading', { level: 1, name: 'Quanto você cobra?' })).toBeInTheDocument();
    await userEvent.type(await screen.findByLabelText('Seu preço (R$)'), '180');
    // Only what the occupation allows, the usual ones first, with the first one chosen
    expect(screen.getAllByRole('radio').map(item => (item as HTMLInputElement).value)).toEqual(['dia', 'servico', 'hora']);
    expect(screen.getByRole('radio', { name: 'por dia' })).toBeChecked();
    for (const label of [t.nome, t.incluso, t.tempo, t.maximo('R$'), t.mostrar]) expect(screen.getByLabelText(label)).not.toBeVisible();
    expectAccessibleScreen();
    await userEvent.dblClick(save());
    const status = (await screen.findByText('Pronto. O seu preço foi salvo.')).closest('[role="status"]') as HTMLElement;
    expect(status).toHaveFocus();
    expect(status).toHaveTextContent(t.salvoVisivel);
    expect(within(status).getByRole('link', { name: t.proximo })).toHaveAttribute('href', '/pro');
    expect(screen.getByText(/R\$\s180,00 por dia/)).toBeInTheDocument();
    expect(inserts()).toEqual([{
      occupation_slug: 'diarista', title: 'Diarista', description: null, price_min_cents: 18000, price_max_cents: null,
      unit: 'dia', duration_minutes: null, active: true, instant_booking: false, provider_id: 'prov-1',
    }]);
  });

  it('never says that clients see it before the approval, of the registration or of the occupation', async () => {
    provider = providerRow({ status: 'pending_review' });
    const view = renderPro('/pro/servicos');
    await userEvent.type(await screen.findByLabelText('Seu preço (R$)'), '180');
    await userEvent.click(save());
    expect(await screen.findByText(t.salvoDepois)).toBeInTheDocument();
    view.unmount();
    services = [];
    provider = providerRow();
    occupations = [occupationRow('diarista', { approved: false })];
    renderPro('/pro/servicos');
    await userEvent.type(await screen.findByLabelText('Seu preço (R$)'), '180');
    await userEvent.click(save());
    expect(await screen.findByText(t.salvoDepois)).toBeInTheDocument();
    expect(screen.queryByText(t.salvoVisivel)).not.toBeInTheDocument();
  });

  it('takes the other units, and says the unit when there is only one', async () => {
    const view = renderPro('/pro/servicos');
    await userEvent.type(await screen.findByLabelText('Seu preço (R$)'), '35,50');
    await userEvent.click(screen.getByRole('radio', { name: 'por hora' }));
    await userEvent.click(save());
    await waitFor(() => expect(inserts()).toEqual([expect.objectContaining({ unit: 'hora', price_min_cents: 3550 })]));
    view.unmount();
    services = [];
    occupations = [occupationRow('cuidador')];
    renderPro('/pro/servicos');
    expect(await screen.findByText('Esse preço é por mês.')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('asks for which work when there is more than one, and changes the units with it', async () => {
    occupations = [occupationRow('diarista'), occupationRow('pintor', { is_primary: false })];
    renderPro('/pro/servicos');
    const work = within(await screen.findByRole('group', { name: t.trabalho }));
    expect(work.getByRole('radio', { name: 'Diarista' })).toBeChecked();
    await userEvent.click(work.getByRole('radio', { name: /Pintor/ }));
    expect(within(screen.getByRole('group', { name: t.unidade })).getAllByRole('radio').map(item => (item as HTMLInputElement).value)).toEqual(['servico', 'm2']);
    await userEvent.type(priceField(), '900');
    await userEvent.click(save());
    await waitFor(() => expect(inserts()).toEqual([expect.objectContaining({ occupation_slug: 'pintor', unit: 'servico', title: expect.stringMatching(/^Pintor/) })]));
  });

  it('shows each mistake under its own field, and sends nothing', async () => {
    renderPro('/pro/servicos');
    await screen.findByLabelText('Seu preço (R$)');
    await userEvent.click(save());
    expect(priceField()).toHaveAccessibleDescription('Escreva o seu preço.');
    expect(priceField()).toHaveAttribute('aria-invalid', 'true');
    expect(priceField()).toHaveFocus();
    await userEvent.type(priceField(), 'cento e oitenta');
    expect(priceField()).toHaveAccessibleDescription('Escreva só o valor. Por exemplo: 180,00.');
    await userEvent.clear(priceField());
    await userEvent.type(priceField(), '180');
    expect(priceField()).not.toHaveAttribute('aria-invalid');
    // A mistake under "Mais opções" opens it
    await userEvent.type(screen.getByLabelText(t.maximo('R$')), '100');
    await userEvent.clear(screen.getByLabelText(t.nome));
    expect(screen.getByLabelText(t.nome)).not.toBeVisible();
    await userEvent.click(save());
    expect(screen.getByLabelText(t.nome)).toBeVisible();
    expect(screen.getByLabelText(t.nome)).toHaveFocus();
    expect(screen.getByLabelText(t.nome)).toHaveAccessibleDescription(t.faltaNome);
    expect(screen.getByLabelText(t.maximo('R$'))).toHaveAccessibleDescription(`${t.maximoDica} ${t.maximoMenor}`);
    expect(inserts()).toEqual([]);
  });

  it('keeps what was written when it could not be saved, and the database has the last word on the unit', async () => {
    const table = fake.tables.services;
    fake.tables.services = (call: TableCall) => (call.op === 'insert' ? ruleError('unit_not_allowed') : table(call));
    renderPro('/pro/servicos');
    await userEvent.type(await screen.findByLabelText('Seu preço (R$)'), '180');
    await userEvent.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta unidade de preço não é permitida para esta ocupação.');
    expect(priceField()).toHaveValue('180');
    expect(save()).toBeEnabled();
    expect(screen.queryByText(t.salvo)).not.toBeInTheDocument();
  });

  it('gives a way forward to who has not said what the work is', async () => {
    occupations = [];
    renderPro('/pro/servicos');
    expect(await screen.findByText(t.semTrabalho)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.abrirCadastro })).toHaveAttribute('href', '/pro/cadastro');
  });

  it('offers to try again when the prices cannot be read', async () => {
    const table = fake.tables.services;
    fake.tables.services = () => ({ data: null, error: { message: 'TypeError: Failed to fetch' } });
    renderPro('/pro/servicos');
    const alert = await screen.findByRole('alert');
    // Without the list, a new price could repeat one that already exists
    expect(screen.queryByLabelText('Seu preço (R$)')).not.toBeInTheDocument();
    fake.tables.services = table;
    await userEvent.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByLabelText('Seu preço (R$)')).toBeInTheDocument();
  });
});

describe('the prices already saved', () => {
  it('are told in one line each, and changing one keeps every other field', async () => {
    services = [service()];
    renderPro('/pro/servicos');
    expect(await screen.findByText(/R\$\s150,00 a R\$\s200,00 por dia/)).toBeInTheDocument();
    expect(screen.getByText('Leva 1 h 15 min.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mudar o preço de Faxina completa' }));
    // The old number is selected: what is typed takes its place
    expect(priceField()).toHaveFocus();
    await userEvent.keyboard('160');
    expect(priceField()).toHaveValue('160');
    // A duration that is not in the list is offered, not lost
    expect(screen.getByLabelText(t.tempo)).toHaveTextContent('1 h 15 min');
    await userEvent.click(save());
    expect(await screen.findByText(t.salvo)).toBeInTheDocument();
    expect(updates()).toEqual([{
      occupation_slug: 'diarista', title: 'Faxina completa', description: 'Casa de até 3 quartos', price_min_cents: 16000, price_max_cents: 20000,
      unit: 'dia', duration_minutes: 75, active: true, instant_booking: false,
    }]);
    expect(screen.getByText(/R\$\s160,00 a R\$\s200,00 por dia/)).toBeInTheDocument();
  });

  it('asks a name for the second price of the same work, so that the client tells them apart', async () => {
    services = [service({ title: 'Diarista', price_max_cents: null })];
    renderPro('/pro/servicos');
    await userEvent.click(await screen.findByRole('button', { name: t.outro }));
    const name = screen.getByLabelText('Nome do serviço');
    expect(name).toBeVisible();
    expect(name).toHaveFocus();
    await userEvent.type(priceField(), '80');
    await userEvent.click(save());
    expect(name).toHaveAccessibleDescription(`${t.nomeDica} ${t.faltaNome}`);
    expect(inserts()).toEqual([]);
    await userEvent.type(name, 'Passar roupa');
    await userEvent.click(save());
    expect(await screen.findByRole('heading', { name: 'Passar roupa' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Diarista' })).toBeInTheDocument();
  });

  it('can be hidden from the page, given a time and deleted, under "Mais opções"', async () => {
    services = [service({ price_max_cents: null, duration_minutes: null })];
    renderPro('/pro/servicos');
    await userEvent.click(await screen.findByRole('button', { name: 'Mudar o preço de Faxina completa' }));
    await userEvent.click(screen.getByText('Mais opções'));
    expect(screen.getByLabelText(t.tempo)).toHaveTextContent(t.tempoNaoDito);
    await userEvent.click(screen.getByLabelText(t.tempo));
    await userEvent.click(within(screen.getByRole('dialog', { name: t.tempo })).getByRole('button', { name: '8 h' }));
    await userEvent.click(screen.getByLabelText(t.mostrar));
    await userEvent.click(save());
    await waitFor(() => expect(updates()).toEqual([expect.objectContaining({ active: false, duration_minutes: 480 })]));
    // Never "your clients see it" for a price that is hidden
    expect(await screen.findAllByText(t.escondido)).toHaveLength(2);
    expect(screen.queryByText(t.salvoVisivel)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Mudar o preço de Faxina completa' }));
    await userEvent.click(screen.getByText('Mais opções'));
    await userEvent.click(screen.getByRole('button', { name: t.apagar }));
    expect(services).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: t.apagarSim }));
    expect(await screen.findByText(t.apagado)).toBeInTheDocument();
    expect(services).toEqual([]);
    // Nothing left: the first price again
    expect(screen.getByLabelText('Seu preço (R$)')).toHaveValue('');
  });

  it('stay as they were on "Cancelar"', async () => {
    services = [service()];
    renderPro('/pro/servicos');
    await userEvent.click(await screen.findByRole('button', { name: 'Mudar o preço de Faxina completa' }));
    await userEvent.keyboard('999');
    await userEvent.click(screen.getByRole('button', { name: t.cancelar }));
    expect(screen.getByText(/R\$\s150,00 a R\$\s200,00 por dia/)).toBeInTheDocument();
    expect(updates()).toEqual([]);
  });

  it('offer the automatic confirmation only with a single price and a time (plan SC-11)', async () => {
    fake.tables.platform_settings = () => ok([{ key: 'instant_booking_enabled', value: true }]);
    refreshPublicSettings();
    services = [service()];
    renderPro('/pro/servicos');
    await userEvent.click(await screen.findByRole('button', { name: 'Mudar o preço de Faxina completa' }));
    const choice = screen.getByLabelText(naHora.profissional.rotulo);
    expect(choice).toBeDisabled();
    expect(screen.getByText(naHora.profissional.falta)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText(t.maximo('R$')));
    await userEvent.click(choice);
    expect(choice).toBeChecked();
    await userEvent.click(save());
    await waitFor(() => expect(services[0]).toMatchObject({ instant_booking: true, price_max_cents: null, duration_minutes: 75 }));
    refreshPublicSettings();
  });
});
