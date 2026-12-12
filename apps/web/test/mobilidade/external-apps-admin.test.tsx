import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RideActivation from '../../pages/admin/RideActivation';
import { rideActivation, type ActivationOverview, type ActivationProposal, type ActivationStop } from '../../services/rideActivation';
import { adminExternalRideApps, setExternalRideApp, setExternalRideAppsEnabled, type AdminExternalApp, type AdminExternalApps } from '../../services/rideExternal';
import { expectAccessibleScreen } from '../a11y/contract';

// The "Outros aplicativos" panel of the release console: the switch of the list, each app and the
// reference values of its estimate. Rehearsal writes at once; live proposes (four eyes) or stops.

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'admin' }, loading: false, isAuthenticated: true, isAdmin: true }),
}));
vi.mock('../../services/rideActivation', async (original) => ({
  ...(await original<typeof import('../../services/rideActivation')>()),
  rideActivation: { overview: vi.fn(), propose: vi.fn(), decide: vi.fn(), withdraw: vi.fn(), disable: vi.fn(), saveSafetyRehearsal: vi.fn() },
}));
vi.mock('../../services/rideExternal', async (original) => ({
  ...(await original<typeof import('../../services/rideExternal')>()),
  adminExternalRideApps: vi.fn(),
  setExternalRideApp: vi.fn(),
  setExternalRideAppsEnabled: vi.fn(),
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const overview: ActivationOverview = {
  environment: 'simulation',
  active_admins: 2,
  domains: [],
  readiness: { area_quote: false, area_dispatch: false, area_monetization: false, modality_car: false, finance_release: false, safety_policy: false },
  finance_release: { enabled: false, evidence_ref: null, until_at: null },
  pending: [],
  decisions: [],
  stops: [],
};
const app = (code: AdminExternalApp['code'], position: number, extra: Partial<AdminExternalApp> = {}): AdminExternalApp => ({
  code, enabled: false, position, estimate: null, evidence_ref: null, valid_until: null, has_prefill: code !== 'indrive', listed: false,
  updated_at: '2026-12-12T12:00:00.000000Z', ...extra,
});
const state = (extra: Partial<AdminExternalApps> = {}): AdminExternalApps => ({
  environment: 'simulation', four_eyes: false, module_enabled: true, quote_enabled: true, in_effect: false,
  switch: { enabled: false, evidence_ref: null, valid_until: null },
  apps: [app('uber', 10), app('99', 20), app('indrive', 30)],
  ...extra,
});
const values = { base_cents: 400, km_cents: 180, minute_cents: 30, minimum_cents: 800, spread_bps: 1500, source_url: 'https://exemplo.invalid/tabela', observed_at: '2026-12-05' };

const open = async () => {
  render(
    <MemoryRouter>
      <RideActivation />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Outros aplicativos' }));
  await screen.findByRole('heading', { level: 4, name: 'Chave da lista' });
};
const type = (form: HTMLElement, label: string | RegExp, value: string) => fireEvent.change(within(form).getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(rideActivation.overview).mockResolvedValue(overview);
  vi.mocked(adminExternalRideApps).mockResolvedValue(state());
});

describe('administração · liberação do turno · outros aplicativos', () => {
  it('começa com tudo desligado e sem valores: nenhum número vem preenchido, e o inDrive não tem campos de estimativa', async () => {
    await open();
    expect(screen.getByText('Chave: desligada')).toBeVisible();
    expect(screen.getByText('Para os passageiros: a lista não aparece')).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['Chave da lista', 'Uber', '99', 'inDrive']);
    expect(screen.getAllByText('Sem valores de referência: o cartão diz que não há estimativa.')).toHaveLength(2);
    expect(screen.queryByLabelText(/centavos/)).toBeNull();
    const uber = screen.getByRole('form', { name: 'Configurar Uber' });
    fireEvent.click(within(uber).getByRole('button', { name: 'Com estimativa da WorkEasy' }));
    for (const label of ['Valor inicial (centavos)', 'Valor por km (centavos)', 'Valor por minuto (centavos)', 'Valor mínimo (centavos)', 'Endereço da fonte dos valores', 'Dia em que os valores foram observados'])
      expect(within(uber).getByLabelText(label)).toHaveValue(label.includes('centavos') ? null : '');
    const inDrive = screen.getByRole('form', { name: 'Configurar inDrive' });
    expect(within(inDrive).queryByRole('button', { name: 'Com estimativa da WorkEasy' })).toBeNull();
    expect(within(inDrive).queryByLabelText(/centavos|fonte|observados/)).toBeNull();
    expect(screen.getByText('Sem estimativa: o preço é combinado com o motorista no aplicativo.')).toBeVisible();
    expectAccessibleScreen();
    expect(setExternalRideApp).not.toHaveBeenCalled();
    expect(setExternalRideAppsEnabled).not.toHaveBeenCalled();
  });

  it.each([
    [{ quote_enabled: false }, 'Para os passageiros: a lista não aparece (a cotação de corridas está desligada)'],
    [{ module_enabled: false, quote_enabled: false }, 'Para os passageiros: a lista não aparece (o módulo de corridas está desligado)'],
  ])('chave ligada com a cotação ou o módulo desligado: a tela diz por que a lista não aparece', async (network, line) => {
    vi.mocked(adminExternalRideApps).mockResolvedValue(state({ ...network, switch: { enabled: true, evidence_ref: null, valid_until: null } }));
    await open();
    expect(screen.getByText(line)).toBeVisible();
  });

  it('ensaio: liga a lista na hora, sem exigir evidência, e desliga com motivo', async () => {
    vi.mocked(setExternalRideAppsEnabled).mockResolvedValue({ applied: true, state: { enabled: true, evidence_ref: null, valid_until: null } });
    await open();
    const form = screen.getByRole('form', { name: 'Chave de outros aplicativos' });
    // The list is read again after the change, and the form follows the new state keeping its message
    vi.mocked(adminExternalRideApps).mockResolvedValue(state({ in_effect: true, switch: { enabled: true, evidence_ref: null, valid_until: null } }));
    fireEvent.click(within(form).getByRole('button', { name: 'Ligar a lista' }));
    expect(await within(form).findByText('Lista de outros aplicativos ligada neste ambiente.')).toBeVisible();
    const [key, enabled, act] = vi.mocked(setExternalRideAppsEnabled).mock.calls[0];
    expect(key).toMatch(UUID);
    expect([enabled, act]).toEqual([true, { evidenceRef: null, validUntil: null, reason: null }]);

    const off = await within(form).findByRole('button', { name: 'Desligar a lista' });
    expect(screen.getByText('Para os passageiros: a lista aparece')).toBeVisible();
    fireEvent.click(off);
    expect(await within(form).findByText('Informe o motivo do desligamento.')).toBeVisible();
    expect(setExternalRideAppsEnabled).toHaveBeenCalledTimes(1);
    type(form, 'Motivo para desligar a lista', ' Revisão jurídica pendente ');
    fireEvent.click(off);
    await waitFor(() => expect(setExternalRideAppsEnabled).toHaveBeenCalledTimes(2));
    expect(vi.mocked(setExternalRideAppsEnabled).mock.calls[1].slice(1)).toEqual([false, { evidenceRef: null, validUntil: null, reason: 'Revisão jurídica pendente' }]);
  });

  it('ensaio: grava um aplicativo com os valores de referência, a fonte e o dia, depois de conferir cada campo', async () => {
    vi.mocked(setExternalRideApp).mockResolvedValue({ applied: true });
    await open();
    const form = screen.getByRole('form', { name: 'Configurar 99' });
    fireEvent.click(within(form).getByRole('button', { name: 'Mostrar 99 aos passageiros' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Com estimativa da WorkEasy' }));
    const save = within(form).getByRole('button', { name: 'Salvar 99' });
    // Submitted directly where a required field is still empty: the browser would stop the click before the form's own check
    fireEvent.submit(form);
    expect(await within(form).findByText(/Informe os quatro valores em centavos inteiros/)).toBeVisible();
    type(form, 'Valor inicial (centavos)', '400');
    type(form, 'Valor por km (centavos)', '180');
    type(form, 'Valor por minuto (centavos)', '30');
    type(form, 'Valor mínimo (centavos)', '0');
    fireEvent.submit(form);
    expect(await within(form).findByText(/O valor mínimo é de pelo menos 1 centavo/)).toBeVisible();
    type(form, 'Valor mínimo (centavos)', '800');
    type(form, 'Endereço da fonte dos valores', 'http://exemplo.invalid/tabela');
    fireEvent.submit(form);
    expect(await within(form).findByText('Informe o endereço https da fonte dos valores.')).toBeVisible();
    type(form, 'Endereço da fonte dos valores', ' https://exemplo.invalid/tabela ');
    type(form, 'Dia em que os valores foram observados', '2999-01-01');
    fireEvent.click(save);
    expect(await within(form).findByText('Informe o dia em que os valores foram observados, até hoje.')).toBeVisible();
    type(form, 'Dia em que os valores foram observados', '2026-12-05');
    expect(setExternalRideApp).not.toHaveBeenCalled();
    fireEvent.click(save);
    expect(await within(form).findByText('99 atualizado neste ambiente.')).toBeVisible();
    const [key, code, enabled, estimate, act] = vi.mocked(setExternalRideApp).mock.calls[0];
    expect(key).toMatch(UUID);
    expect([code, enabled, estimate, act]).toEqual(['99', true, values, { evidenceRef: null, validUntil: null, reason: null }]);
    expectAccessibleScreen();
  });

  it('mostra os valores gravados com a fonte e o dia, e desligar sem estimativa remove os valores', async () => {
    vi.mocked(adminExternalRideApps).mockResolvedValue(state({ apps: [app('uber', 10, { enabled: true, listed: true, estimate: values }), app('99', 20), app('indrive', 30)] }));
    vi.mocked(setExternalRideApp).mockResolvedValue({ applied: true });
    await open();
    expect(screen.getByText(/Valores de referência: inicial R\$\s4,00, km R\$\s1,80, minuto R\$\s0,30, mínimo R\$\s8,00, margem de 15% para cada lado, observados em 05\/12\/2026\./)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Fonte dos valores' })).toHaveAttribute('href', 'https://exemplo.invalid/tabela');
    const form = screen.getByRole('form', { name: 'Configurar Uber' });
    expect(within(form).getByLabelText('Valor por km (centavos)')).toHaveValue(180);
    fireEvent.click(within(form).getByRole('button', { name: 'Mostrar Uber aos passageiros' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Com estimativa da WorkEasy' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Desligar Uber' }));
    expect(await within(form).findByText('Uber desligado e sem valores de referência.')).toBeVisible();
    expect(vi.mocked(setExternalRideApp).mock.calls[0].slice(1)).toEqual(['uber', false, null, { evidenceRef: null, validUntil: null, reason: null }]);
  });

  it('ambiente real: ligar e informar valores são propostas com evidência e validade; desligar pede motivo e vale na hora', async () => {
    vi.mocked(adminExternalRideApps).mockResolvedValue(state({ environment: 'live', four_eyes: true }));
    vi.mocked(setExternalRideAppsEnabled).mockResolvedValue({ applied: false, proposal: {} as ActivationProposal });
    vi.mocked(setExternalRideApp).mockResolvedValueOnce({ applied: false, proposal: {} as ActivationProposal }).mockResolvedValue({ applied: true, stop: {} as ActivationStop });
    await open();
    expect(screen.getByText('Ambiente desta implantação: real')).toBeVisible();
    const form = screen.getByRole('form', { name: 'Chave de outros aplicativos' });
    const propose = within(form).getByRole('button', { name: 'Propor ligar a lista' });
    fireEvent.submit(form);
    expect(await within(form).findByText('Informe a referência da evidência arquivada.')).toBeVisible();
    type(form, 'Referência da evidência', ' JUR-2026-041 ');
    fireEvent.submit(form);
    expect(await within(form).findByText('Informe uma validade futura.')).toBeVisible();
    expect(setExternalRideAppsEnabled).not.toHaveBeenCalled();
    type(form, 'Validade (horário de São Paulo)', '2999-06-01T10:00');
    fireEvent.click(propose);
    expect(await within(form).findByText(/Proposta para ligar a lista enviada\. A proposta só vale depois que outro administrador financeiro ativo aprovar/)).toBeVisible();
    const [, enabled, act] = vi.mocked(setExternalRideAppsEnabled).mock.calls[0];
    expect(enabled).toBe(true);
    expect(act).toMatchObject({ evidenceRef: 'JUR-2026-041', reason: null });
    expect(Date.parse(String(act.validUntil))).toBe(Date.parse('2999-06-01T13:00:00Z'));

    const uber = screen.getByRole('form', { name: 'Configurar Uber' });
    fireEvent.click(within(uber).getByRole('button', { name: 'Mostrar Uber aos passageiros' }));
    fireEvent.submit(uber);
    expect(await within(uber).findByText('Informe a referência da evidência arquivada.')).toBeVisible();
    type(uber, 'Referência da evidência', 'JUR-2026-041');
    type(uber, 'Validade (horário de São Paulo)', '2999-06-01T10:00');
    fireEvent.click(within(uber).getByRole('button', { name: 'Enviar proposta' }));
    expect(await within(uber).findByText(/Proposta para Uber enviada\./)).toBeVisible();
    expect(vi.mocked(setExternalRideApp).mock.calls[0].slice(1, 4)).toEqual(['uber', true, null]);
    expect(vi.mocked(setExternalRideApp).mock.calls[0][4]).toMatchObject({ evidenceRef: 'JUR-2026-041' });

    const ninetyNine = screen.getByRole('form', { name: 'Configurar 99' });
    fireEvent.click(within(ninetyNine).getByRole('button', { name: 'Desligar 99' }));
    expect(await within(ninetyNine).findByText('Informe o motivo do desligamento.')).toBeVisible();
    type(ninetyNine, 'Motivo para desligar 99', 'Pedido do jurídico');
    fireEvent.click(within(ninetyNine).getByRole('button', { name: 'Desligar 99' }));
    expect(await within(ninetyNine).findByText('99 desligado e sem valores de referência.')).toBeVisible();
    expect(vi.mocked(setExternalRideApp).mock.calls[1].slice(1)).toEqual(['99', false, null, { evidenceRef: null, validUntil: null, reason: 'Pedido do jurídico' }]);
    expectAccessibleScreen();
  });

  it('repete a mesma chave quando a gravação falha e é tentada de novo', async () => {
    vi.mocked(setExternalRideApp).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ applied: true });
    await open();
    const form = screen.getByRole('form', { name: 'Configurar inDrive' });
    fireEvent.click(within(form).getByRole('button', { name: 'Mostrar inDrive aos passageiros' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Salvar inDrive' }));
    expect(await within(form).findByRole('alert')).toBeVisible();
    fireEvent.click(within(form).getByRole('button', { name: 'Salvar inDrive' }));
    expect(await within(form).findByText('inDrive atualizado neste ambiente.')).toBeVisible();
    const calls = vi.mocked(setExternalRideApp).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][0]).toBe(calls[0][0]);
    expect(calls[1].slice(1)).toEqual(['indrive', true, null, { evidenceRef: null, validUntil: null, reason: null }]);
  });
});
