import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Suspense } from 'react';
import { MemoryRouter, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RideActivation from '../../pages/admin/RideActivation';
import { adminRoutes } from '../../pages/admin/routes';
import { rideActivation, type ActivationOverview, type ActivationProposal } from '../../services/rideActivation';
import { expectAccessibleScreen } from '../a11y/contract';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'admin' }, loading: false, isAuthenticated: true, isAdmin: true }),
}));
vi.mock('../../services/rideActivation', async (original) => ({
  ...(await original<typeof import('../../services/rideActivation')>()),
  rideActivation: { overview: vi.fn(), propose: vi.fn(), decide: vi.fn(), withdraw: vi.fn(), disable: vi.fn() },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const readiness = { area_quote: true, area_dispatch: false, area_monetization: false, modality_car: false, finance_release: false, safety_policy: false };
const proposal = (id: string, extra: Partial<ActivationProposal> = {}): ActivationProposal => ({
  id,
  domain: 'area',
  label: 'Áreas do corredor',
  target: { area: 'Saúde' },
  payload: {},
  before: null,
  after: { area: 'Saúde', legal_ref: 'DOM-2026-001', quote_enabled: true, dispatch_enabled: false },
  evidence_ref: 'ATO-2026-001',
  valid_until: '2027-01-10T15:00:00.000000Z',
  proposer_label: 'Admin A',
  mine: false,
  created_at: '2026-11-28T12:00:00.000000Z',
  expires_at: '2026-12-01T12:00:00.000000Z',
  status: 'pending',
  approver_label: null,
  decided_at: null,
  decision_note: null,
  ...extra,
});
const overview: ActivationOverview = {
  environment: 'simulation',
  active_admins: 2,
  domains: [
    {
      domain: 'area',
      label: 'Áreas do corredor',
      live: [
        { area: 'Jabaquara', legal_ref: 'DOM-2026-002', privacy_ref: 'DPO-1', ops_ref: 'OPS-1', until_at: '2027-01-10T15:00:00.000000Z', quote_enabled: true, dispatch_enabled: false, monetization_enabled: false },
      ],
    },
    {
      domain: 'modality',
      label: 'Modalidades da praça',
      live: [
        { market: 'sao-paulo', modality: 'car', label: 'Carro', operational: true, status: 'inventory', authorization_ref: null, valid_until: null, open_from: null, open_until: null, roles: ['passenger'] },
      ],
    },
    {
      domain: 'network',
      label: 'Chaves da rede',
      live: { module_enabled: true, quote_enabled: false, dispatch_enabled: false, monetization_enabled: false, release_ref: 'ATO-2026-009', release_until: '2027-01-10T15:00:00.000000Z' },
    },
  ],
  readiness,
  finance_release: { enabled: false, evidence_ref: null, until_at: null },
  pending: [proposal('p-outro'), proposal('p-meu', { mine: true, domain: 'network', label: 'Chaves da rede', target: {}, before: { module_enabled: false }, after: { module_enabled: true } })],
  decisions: [proposal('p-velho', { status: 'approved', approver_label: 'Admin B', decided_at: '2026-11-27T12:00:00.000000Z', decision_note: 'Conferido' })],
  stops: [],
};
const open = () =>
  render(
    <MemoryRouter>
      <RideActivation />
    </MemoryRouter>,
  );
const panel = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const card = (name: string) => screen.getByRole('article', { name });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(rideActivation.overview).mockResolvedValue(overview);
});

describe('administração · liberação do turno', () => {
  it('abre /admin/corridas/liberacao dentro da administração, com o link depois do placar', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/corridas/liberacao']}>
        <Suspense fallback={<p>Carregando</p>}>
          <Routes>{adminRoutes}</Routes>
        </Suspense>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Liberação do turno' })).toBeInTheDocument();
    const menu = within(screen.getByRole('navigation', { name: 'Administração' }));
    const links = menu.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links.indexOf('/admin/corridas/liberacao')).toBe(links.indexOf('/admin/corridas/placar') + 1);
    expect(menu.getByRole('link', { name: 'Liberação do turno' })).toHaveAttribute('aria-current', 'page');
  });

  it('mostra as propostas pendentes com o antes e o depois, e só quem não propôs aprova', async () => {
    open();
    expect(await screen.findByText('2 propostas pendentes.')).toBeVisible();
    expect(screen.getByText(/Esta implantação é de ensaio/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Propostas e decisões' })).toHaveAttribute('aria-pressed', 'true');
    const other = await screen.findByRole('article', { name: 'Proposta Áreas do corredor · Saúde' });
    const table = within(other).getByRole('table', { name: 'O que muda' });
    const row = within(table).getByRole('row', { name: /Cotação/ });
    expect(within(row).getByText('Ligado')).toBeVisible();
    expect(within(other).getByRole('button', { name: 'Aprovar' })).toBeVisible();
    const mine = card('Proposta Chaves da rede · rede');
    expect(within(mine).queryByRole('button', { name: 'Aprovar' })).toBeNull();
    expect(within(mine).getByRole('button', { name: 'Retirar proposta' })).toBeVisible();
    expect(screen.getByText(/Aprovada · Áreas do corredor · Saúde/)).toBeVisible();
    expectAccessibleScreen();
  });

  it('aprova repetindo a mesma chave depois de uma falha e rejeita só com nota', async () => {
    vi.mocked(rideActivation.decide).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(proposal('p-outro', { status: 'approved' }));
    open();
    const other = await screen.findByRole('article', { name: 'Proposta Áreas do corredor · Saúde' });
    fireEvent.click(within(other).getByRole('button', { name: 'Aprovar' }));
    expect(await within(other).findByRole('alert')).toBeVisible();
    fireEvent.click(within(other).getByRole('button', { name: 'Aprovar' }));
    expect(await within(other).findByText(/Proposta aprovada/)).toBeVisible();
    const calls = vi.mocked(rideActivation.decide).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0].slice(0, 3)).toEqual(['p-outro', true, null]);
    expect(calls[0][3]).toMatch(UUID);
    expect(calls[1][3]).toBe(calls[0][3]);

    fireEvent.click(within(other).getByRole('button', { name: 'Rejeitar' }));
    expect(await within(other).findByText('Escreva o motivo da rejeição.')).toBeVisible();
    expect(calls).toHaveLength(2);
    fireEvent.change(within(other).getByLabelText('Nota da decisão (obrigatória para rejeitar)'), { target: { value: ' Falta o parecer ' } });
    fireEvent.click(within(other).getByRole('button', { name: 'Rejeitar' }));
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[2].slice(0, 3)).toEqual(['p-outro', false, 'Falta o parecer']);
    expect(calls[2][3]).not.toBe(calls[0][3]);
  });

  it('retira a própria proposta', async () => {
    vi.mocked(rideActivation.withdraw).mockResolvedValue(proposal('p-meu', { status: 'withdrawn' }));
    open();
    await screen.findByRole('article', { name: 'Proposta Chaves da rede · rede' });
    fireEvent.click(within(card('Proposta Chaves da rede · rede')).getByRole('button', { name: 'Retirar proposta' }));
    await waitFor(() => expect(rideActivation.withdraw).toHaveBeenCalledWith('p-meu', expect.stringMatching(UUID)));
  });

  it('propõe uma área com as referências, as chaves e a validade, e mostra a recusa do servidor', async () => {
    vi.mocked(rideActivation.propose).mockRejectedValueOnce({ code: 'P0001', message: 'ride_activation_evidence_required', details: null, hint: null });
    open();
    await panel('Áreas do corredor');
    const form = await screen.findByRole('form', { name: 'Propor área do corredor' });
    expect(screen.getByRole('heading', { name: 'Jabaquara' })).toBeVisible();
    const fill = (label: string, value: string) => fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    fill('Área', ' Saúde ');
    fill('Referência jurídica', 'DOM-2026-001');
    fill('Referência de privacidade', 'DPO-2026-014');
    fill('Referência da operação', 'OPS-2026-031');
    fill('Referência da evidência', 'Fictício-1');
    fill('Validade (horário de São Paulo)', '2030-01-10T12:00');
    fireEvent.click(within(form).getByRole('button', { name: 'Despacho' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Enviar proposta' }));
    expect(await within(form).findByText('Despacho e cobrança só ligam com a cotação ligada.')).toBeVisible();
    expect(rideActivation.propose).not.toHaveBeenCalled();
    fireEvent.click(within(form).getByRole('button', { name: 'Cotação' }));
    expect(within(form).getByRole('button', { name: 'Cotação' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(form).getByRole('button', { name: 'Enviar proposta' }));
    expect(await within(form).findByText(/informe uma evidência arquivada, que não seja de ensaio/)).toBeVisible();
    expect(vi.mocked(rideActivation.propose).mock.calls[0][0]).toEqual({
      domain: 'area',
      target: { area: 'Saúde' },
      payload: { legal_ref: 'DOM-2026-001', privacy_ref: 'DPO-2026-014', ops_ref: 'OPS-2026-031', quote_enabled: true, dispatch_enabled: true, monetization_enabled: false },
      evidenceRef: 'Fictício-1',
      validUntil: '2030-01-10T15:00:00.000Z',
    });
  });

  it('desliga uma área na hora, com motivo', async () => {
    vi.mocked(rideActivation.disable).mockResolvedValue({ id: 's1', domain: 'area', target: { area: 'Jabaquara' }, before: null, after: null, reason: 'x', actor_label: null, stopped_at: '2026-11-28T12:00:00Z', changed: true });
    open();
    await panel('Áreas do corredor');
    const stop = await screen.findByRole('form', { name: 'Desligar a área Jabaquara' });
    fireEvent.click(within(stop).getByRole('button', { name: 'Desligar' }));
    expect(await within(stop).findByText('Informe o motivo do desligamento.')).toBeVisible();
    expect(rideActivation.disable).not.toHaveBeenCalled();
    fireEvent.change(within(stop).getByLabelText('Motivo para desligar a área Jabaquara'), { target: { value: 'Exigência nova do CMUV' } });
    fireEvent.click(within(stop).getByRole('button', { name: 'Desligar' }));
    expect(await within(stop).findByText('Desligamento registrado (a área Jabaquara).')).toBeVisible();
    expect(rideActivation.disable).toHaveBeenCalledWith('area', { area: 'Jabaquara' }, 'Exigência nova do CMUV', expect.stringMatching(UUID));
  });

  it('desliga só a cobrança da área, sem proposta', async () => {
    vi.mocked(rideActivation.disable).mockResolvedValue({ id: 's1b', domain: 'area', target: { area: 'Jabaquara', switch: 'monetization' }, before: null, after: null, reason: 'x', actor_label: null, stopped_at: '2026-11-28T12:00:00Z', changed: true });
    open();
    await panel('Áreas do corredor');
    const stop = await screen.findByRole('form', { name: 'Desligar a área Jabaquara' });
    fireEvent.change(within(stop).getByLabelText('O que desligar'), { target: { value: 'monetization' } });
    fireEvent.change(within(stop).getByLabelText('Motivo para desligar a área Jabaquara'), { target: { value: 'Cobrança suspensa' } });
    fireEvent.click(within(stop).getByRole('button', { name: 'Desligar' }));
    expect(await within(stop).findByText('Desligamento registrado (a área Jabaquara: só a cobrança).')).toBeVisible();
    expect(rideActivation.disable).toHaveBeenCalledWith('area', { area: 'Jabaquara', switch: 'monetization' }, 'Cobrança suspensa', expect.stringMatching(UUID));
    expect(rideActivation.propose).not.toHaveBeenCalled();
  });

  it('encurta a validade do ato da rede na hora, sem proposta', async () => {
    vi.mocked(rideActivation.disable).mockResolvedValue({ id: 's3', domain: 'network', target: {}, before: null, after: null, reason: 'x', actor_label: null, stopped_at: '2026-11-28T12:00:00Z', changed: true });
    open();
    await panel('Chaves da rede');
    expect(await screen.findByText('Apólice real em vigor nos dois sentidos entre áreas com cotação: pendente')).toBeVisible();
    const stop = screen.getByRole('form', { name: 'Desligar a rede' });
    fireEvent.change(within(stop).getByLabelText('Motivo para desligar a rede'), { target: { value: 'Ato revisto' } });
    fireEvent.change(within(stop).getByLabelText('Encurtar a validade para (opcional)'), { target: { value: '2030-01-10T12:00' } });
    fireEvent.click(within(stop).getByRole('button', { name: 'Encurtar' }));
    expect(await within(stop).findByText(/Encurtamento registrado: a rede termina em/)).toBeVisible();
    expect(rideActivation.disable).toHaveBeenCalledWith('network', { until: '2030-01-10T15:00:00.000Z' }, 'Ato revisto', expect.stringMatching(UUID));
    expect(rideActivation.propose).not.toHaveBeenCalled();
  });

  it('propõe a autorização da modalidade com janela e papéis', async () => {
    vi.mocked(rideActivation.propose).mockResolvedValue(proposal('p-mod'));
    open();
    await panel('Modalidades da praça');
    const form = await screen.findByRole('form', { name: 'Propor autorização de modalidade' });
    expect(screen.getByText(/todas seguem em inventário/)).toBeVisible();
    const fill = (label: string, value: string) => fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    fill('Modalidade', 'sao-paulo/car');
    fill('Referência da evidência', 'CMUV-2026-077');
    fill('Validade (horário de São Paulo)', '2030-01-10T12:00');
    fill('Abre às (opcional)', '07:00');
    fill('Fecha às (opcional)', '19:00');
    fireEvent.click(within(form).getByRole('button', { name: 'Enviar proposta' }));
    expect(await within(form).findByText(/Proposta de autorização de Carro enviada/)).toBeVisible();
    expect(vi.mocked(rideActivation.propose).mock.calls[0][0]).toEqual({
      domain: 'modality',
      target: { market: 'sao-paulo', modality: 'car' },
      payload: { open_from: '07:00', open_until: '19:00', roles: ['passenger'] },
      evidenceRef: 'CMUV-2026-077',
      validUntil: '2030-01-10T15:00:00.000Z',
    });
  });

  it('mostra as chaves da rede e os pré-requisitos, propõe em ordem e desliga a rede', async () => {
    vi.mocked(rideActivation.disable).mockResolvedValue({ id: 's2', domain: 'network', target: {}, before: null, after: null, reason: 'x', actor_label: null, stopped_at: '2026-11-28T12:00:00Z', changed: true });
    open();
    await panel('Chaves da rede');
    const form = await screen.findByRole('form', { name: 'Propor chaves da rede' });
    expect(screen.getByText('Carro econômico autorizado na praça: pendente')).toBeVisible();
    expect(screen.getByText('Área real com cotação e validade em dia: atendido')).toBeVisible();
    fireEvent.click(within(form).getByRole('button', { name: 'Cotação' }));
    fireEvent.change(within(form).getByLabelText('Referência da evidência'), { target: { value: 'ATO-2026-009' } });
    fireEvent.change(within(form).getByLabelText('Validade (horário de São Paulo)'), { target: { value: '2030-01-10T12:00' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Enviar proposta' }));
    expect(await within(form).findByText(/ligam em ordem/)).toBeVisible();
    expect(rideActivation.propose).not.toHaveBeenCalled();
    const stop = screen.getByRole('form', { name: 'Desligar a rede' });
    fireEvent.change(within(stop).getByLabelText('Motivo para desligar a rede'), { target: { value: 'Plantão sem suplente' } });
    fireEvent.click(within(stop).getByRole('button', { name: 'Desligar' }));
    await waitFor(() => expect(rideActivation.disable).toHaveBeenCalledWith('network', {}, 'Plantão sem suplente', expect.stringMatching(UUID)));
  });

  it('avisa quando só há um administrador ativo', async () => {
    vi.mocked(rideActivation.overview).mockResolvedValue({ ...overview, active_admins: 1, environment: 'live', pending: [] });
    open();
    expect(await screen.findByText(/Há só um administrador ativo/)).toBeVisible();
    expect(screen.getAllByText('Nenhuma proposta pendente.')).toHaveLength(2);
    expect(screen.queryByText(/Esta implantação é de ensaio/)).toBeNull();
  });
});
