import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RideActivation from '../../pages/admin/RideActivation';
import { rideActivation, type ActivationOverview, type ActivationStop } from '../../services/rideActivation';
import { expectAccessibleScreen } from '../a11y/contract';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'admin' }, loading: false, isAuthenticated: true, isAdmin: true }),
}));
vi.mock('../../services/rideActivation', async (original) => ({
  ...(await original<typeof import('../../services/rideActivation')>()),
  rideActivation: {
    overview: vi.fn(),
    propose: vi.fn(),
    decide: vi.fn(),
    withdraw: vi.fn(),
    disable: vi.fn(),
    saveSafetyRehearsal: vi.fn(),
  },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FAR = '2030-01-10T15:00:00.000000Z';
const overview: ActivationOverview = {
  environment: 'simulation',
  active_admins: 2,
  domains: [
    {
      domain: 'safety',
      label: 'Seguro do corredor',
      live: {
        policies: [
          {
            origin: 'Saúde',
            destination: 'Jabaquara',
            from: '2026-11-01T12:00:00.000000Z',
            until: FAR,
            insurer: 'Seguradora A',
            coverage: 'Acidentes pessoais',
            exclusions: 'Nenhuma',
            territory: 'Corredor',
            claim_channel: 'Central da operação',
            approval_ref: 'APO-2026-001',
            reply_minutes: 30,
            emergency_number: null,
          },
        ],
        simulation: [],
        areas: [],
      },
    },
    {
      domain: 'staffing',
      label: 'Plantão titular e suplente',
      live: {
        coverage: [
          {
            id: 's1',
            pilot: 'p1',
            from: '2026-11-01T12:00:00.000000Z',
            until: FAR,
            lead_id: 'a1',
            lead_name: 'Admin A',
            backup_id: 'a2',
            backup_name: 'Admin B',
            channel: 'email',
            address: 'plantao@exemplo.com.br',
            team: 'Equipe do turno',
            verified_ref: 'CAN-2026-001',
            staffed: true,
          },
        ],
        admins: [],
        pilots: [],
      },
    },
    {
      domain: 'psp',
      label: 'PSP e liberação financeira',
      live: {
        finance: { enabled: true, evidence_ref: 'FIN-2026-001', until_at: FAR },
        corridors: [],
      },
    },
    {
      domain: 'method',
      label: 'Meios de pagamento',
      live: [
        {
          origin: 'Saúde',
          destination: 'Jabaquara',
          method: 'pix',
          evidence_ref: 'PIX-2026-001',
          valid_from: '2026-11-01T12:00:00.000000Z',
          valid_until: FAR,
          active: true,
        },
      ],
    },
  ],
  readiness: { area_quote: false, area_dispatch: false, area_monetization: false, modality_car: false, finance_release: true, safety_policy: false },
  finance_release: { enabled: true, evidence_ref: 'FIN-2026-001', until_at: FAR },
  pending: [],
  decisions: [],
  stops: [],
};
const stop = (extra: Partial<ActivationStop> = {}): ActivationStop => ({
  id: 'st1',
  domain: 'staffing',
  target: {},
  before: null,
  after: null,
  reason: 'motivo',
  actor_label: 'Admin A',
  stopped_at: '2026-11-28T12:00:00.000000Z',
  ...extra,
});
const open = async (name: string) => {
  render(
    <MemoryRouter>
      <RideActivation />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name }));
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(rideActivation.overview).mockResolvedValue(overview);
});

describe('administração · liberação do turno · seguro, plantão, PSP e meios', () => {
  it('lista os quatro painéis novos depois das chaves da rede', async () => {
    render(
      <MemoryRouter>
        <RideActivation />
      </MemoryRouter>,
    );
    await screen.findByRole('button', { name: 'Chaves da rede' });
    const labels = screen.getAllByRole('button', { pressed: false }).map((b) => b.textContent);
    expect(labels.slice(labels.indexOf('Chaves da rede'))).toEqual([
      'Chaves da rede',
      'Seguro do corredor',
      'Plantão titular e suplente',
      'PSP e liberação financeira',
      'Meios de pagamento',
      'Recebimento da frota',
      'Cobrança de empresas',
      'Outros aplicativos',
      'Sinais da corrida',
      'Despacho por posição',
      'Carro no mapa desde o aceite',
    ]);
  });

  it('encerra a escala de plantão na hora e repete a mesma chave depois de uma falha', async () => {
    vi.mocked(rideActivation.disable).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(stop());
    await open('Plantão titular e suplente');
    const form = await screen.findByRole('form', { name: 'Encerrar a escala' });
    fireEvent.click(within(form).getByRole('button', { name: 'Encerrar' }));
    expect(await within(form).findByText('Informe o motivo do encerramento.')).toBeVisible();
    expect(rideActivation.disable).not.toHaveBeenCalled();
    fireEvent.change(within(form).getByLabelText('Motivo para encerrar a escala'), { target: { value: ' Fim do piloto ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Encerrar' }));
    expect(await within(form).findByRole('alert')).toBeVisible();
    fireEvent.click(within(form).getByRole('button', { name: 'Encerrar' }));
    expect(await within(form).findByText(/Encerramento registrado/)).toBeVisible();
    const calls = vi.mocked(rideActivation.disable).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0].slice(0, 3)).toEqual(['staffing', { id: 's1' }, 'Fim do piloto']);
    expect(calls[0][3]).toMatch(UUID);
    expect(calls[1][3]).toBe(calls[0][3]);
    expectAccessibleScreen();
  });

  it('desliga a liberação financeira com motivo, por um administrador', async () => {
    vi.mocked(rideActivation.disable).mockResolvedValue(stop({ domain: 'psp' }));
    await open('PSP e liberação financeira');
    const form = await screen.findByRole('form', { name: 'Desligar ou encurtar a liberação financeira' });
    fireEvent.change(within(form).getByLabelText('Motivo (a liberação financeira)'), { target: { value: 'Contrato suspenso' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Desligar' }));
    expect(await within(form).findByText(/Desligamento registrado/)).toBeVisible();
    const [domain, target, reason, key] = vi.mocked(rideActivation.disable).mock.calls[0];
    expect([domain, target, reason]).toEqual(['psp', { scope: 'finance' }, 'Contrato suspenso']);
    expect(key).toMatch(UUID);
  });

  it('encurta o Pix do corredor levando a nova data de fim no alvo', async () => {
    vi.mocked(rideActivation.disable).mockResolvedValue(stop({ domain: 'method' }));
    await open('Meios de pagamento');
    expect(await screen.findByText(/Cartão e os demais meios seguem desligados/)).toBeVisible();
    const form = screen.getByRole('form', { name: 'Desligar ou encurtar o Pix de Saúde → Jabaquara' });
    fireEvent.change(within(form).getByLabelText('Motivo (o Pix de Saúde → Jabaquara)'), { target: { value: 'Revisão do contrato' } });
    fireEvent.change(within(form).getByLabelText('Novo fim (opcional)'), { target: { value: '2029-06-01T10:00' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Encurtar' }));
    expect(await within(form).findByText(/Fim antecipado registrado/)).toBeVisible();
    const [domain, target, reason] = vi.mocked(rideActivation.disable).mock.calls[0];
    expect(domain).toBe('method');
    expect(reason).toBe('Revisão do contrato');
    expect(target).toMatchObject({ origin: 'Saúde', destination: 'Jabaquara', method: 'pix' });
    expect(Date.parse(String(target.until))).toBe(Date.parse('2029-06-01T13:00:00Z'));
  });

  it('grava a apólice de ensaio sem aprovação e encerra a apólice real com motivo', async () => {
    vi.mocked(rideActivation.saveSafetyRehearsal).mockResolvedValue({});
    vi.mocked(rideActivation.disable).mockResolvedValue(stop({ domain: 'safety' }));
    await open('Seguro do corredor');
    expect(await screen.findByText('Seguradora A')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Gravar apólice de ensaio' }));
    const form = screen.getByRole('form', { name: 'Gravar apólice de ensaio' });
    const fill = (label: string, value: string) => fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    fill('Origem', 'Saúde');
    fill('Destino', 'Jabaquara');
    fill('Início do período (horário de São Paulo)', '2026-12-01T09:00');
    fill('Seguradora', 'Seguradora fictícia');
    fill('Coberturas e limites', 'Acidentes pessoais');
    fill('Exclusões', 'Nenhuma');
    fill('Território', 'Corredor');
    fill('Canal de sinistro', 'Central');
    fill('Fim do período (horário de São Paulo)', '2027-01-01T09:00');
    fireEvent.click(within(form).getByRole('button', { name: 'Gravar ensaio' }));
    expect(await within(form).findByText('Apólice de ensaio gravada.')).toBeVisible();
    const [target, payload, ref, , key] = vi.mocked(rideActivation.saveSafetyRehearsal).mock.calls[0];
    expect(target).toMatchObject({ origin: 'Saúde', destination: 'Jabaquara' });
    expect(payload).toMatchObject({ insurer: 'Seguradora fictícia', reply_minutes: 30, emergency_number: null });
    expect(ref).toBe('ficticio-o17-seguro');
    expect(key).toMatch(UUID);
    expect(rideActivation.propose).not.toHaveBeenCalled();

    const end = screen.getByRole('form', { name: 'Encerrar a apólice' });
    fireEvent.change(within(end).getByLabelText('Motivo para encerrar a apólice'), { target: { value: 'Apólice cancelada' } });
    fireEvent.click(within(end).getByRole('button', { name: 'Encerrar' }));
    await waitFor(() => expect(rideActivation.disable).toHaveBeenCalledTimes(1));
    expect(vi.mocked(rideActivation.disable).mock.calls[0].slice(0, 3)).toEqual([
      'safety',
      { origin: 'Saúde', destination: 'Jabaquara', from: '2026-11-01T12:00:00.000000Z' },
      'Apólice cancelada',
    ]);
  });
});

// Plan FD-12: the ride signals follow the same four eyes, evidence and validity.
describe('sinais da corrida', () => {
  const signals: ActivationOverview = {
    ...overview,
    domains: [
      {
        domain: 'signal',
        label: 'Sinais da corrida',
        live: [
          { signal: 'location', enabled: true, evidence_ref: 'PAR-2026-01', valid_until: FAR },
          { signal: 'push', enabled: false, evidence_ref: null, valid_until: null },
        ],
      },
    ],
  };
  const open = async () => {
    vi.mocked(rideActivation.overview).mockResolvedValue(signals);
    render(
      <MemoryRouter>
        <RideActivation />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Sinais da corrida' }));
    return within(await screen.findByRole('region', { name: 'Aviso no aparelho do motorista' }));
  };

  it('propõe ligar um sinal com evidência e validade, sem outro dado', async () => {
    vi.mocked(rideActivation.propose).mockResolvedValue({} as never);
    const push = await open();
    expect(push.getByText('Desligado.')).toBeInTheDocument();
    const form = push.getByRole('form');
    fireEvent.submit(form);
    expect(rideActivation.propose).not.toHaveBeenCalled();
    fireEvent.change(push.getByLabelText(/evidência/i), { target: { value: 'PAR-2026-02' } });
    fireEvent.change(push.getByLabelText(/validade|válida/i), { target: { value: '2030-01-10T12:00' } });
    fireEvent.submit(form);
    await waitFor(() => expect(rideActivation.propose).toHaveBeenCalledTimes(1));
    expect(vi.mocked(rideActivation.propose).mock.calls[0][0]).toMatchObject({
      domain: 'signal', target: { signal: 'push' }, payload: {}, evidenceRef: 'PAR-2026-02',
    });
  });

  it('desliga um sinal na hora, com motivo', async () => {
    vi.mocked(rideActivation.disable).mockResolvedValue({ changed: true } as ActivationStop);
    await open();
    fireEvent.change(screen.getByLabelText('Motivo para desligar posição do motorista'), { target: { value: 'Parecer retirado' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Desligar posição do motorista' }));
    await waitFor(() => expect(rideActivation.disable).toHaveBeenCalledTimes(1));
    expect(vi.mocked(rideActivation.disable).mock.calls[0].slice(0, 3)).toEqual(['signal', { signal: 'location' }, 'Parecer retirado']);
  });
});

// Plan DM-03: the dispatch by position of a market follows the same four eyes, evidence and validity.
describe('despacho por posição', () => {
  const state = { market: 'sao-paulo', enabled: false, offer_seconds: 20, max_candidates: 6, radius_m: 4000, evidence_ref: null, valid_until: null, location: true };
  const open = async (live: object[]) => {
    vi.mocked(rideActivation.overview).mockResolvedValue({ ...overview, domains: [{ domain: 'proximity', label: 'Despacho por posição', live }] } as ActivationOverview);
    render(
      <MemoryRouter>
        <RideActivation />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Despacho por posição' }));
    return within(await screen.findByRole('region', { name: 'Praça sao-paulo' }));
  };

  it('propõe ligar uma praça com evidência e validade', async () => {
    vi.mocked(rideActivation.propose).mockResolvedValue({} as never);
    const market = await open([state]);
    expect(market.getByText('Desligado: a corrida é oferecida por área.')).toBeInTheDocument();
    expect(market.getByText('Uma oferta por vez, de 20 segundos, para até 6 motoristas em até 4000 metros.')).toBeInTheDocument();
    fireEvent.submit(market.getByRole('form'));
    expect(rideActivation.propose).not.toHaveBeenCalled();
    fireEvent.change(market.getByLabelText(/evidência/i), { target: { value: 'PAR-2026-03' } });
    fireEvent.change(market.getByLabelText(/validade|válida/i), { target: { value: '2030-01-10T12:00' } });
    fireEvent.submit(market.getByRole('form'));
    await waitFor(() => expect(rideActivation.propose).toHaveBeenCalledTimes(1));
    expect(vi.mocked(rideActivation.propose).mock.calls[0][0]).toMatchObject({
      domain: 'proximity', target: { market: 'sao-paulo' }, payload: {}, evidenceRef: 'PAR-2026-03',
    });
  });

  it('sem a posição do motorista, diz o que ligar antes e não abre a proposta', async () => {
    const market = await open([{ ...state, location: false }]);
    expect(market.getByText(/ligue antes "Posição do motorista"/)).toBeInTheDocument();
    expect(market.queryByRole('form')).not.toBeInTheDocument();
  });

  it('desliga na hora, com motivo', async () => {
    vi.mocked(rideActivation.disable).mockResolvedValue({ changed: true } as ActivationStop);
    await open([{ ...state, enabled: true, valid_until: FAR }]);
    fireEvent.change(screen.getByLabelText('Motivo para desligar despacho por posição'), { target: { value: 'Falha no ensaio' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Desligar despacho por posição' }));
    await waitFor(() => expect(rideActivation.disable).toHaveBeenCalledTimes(1));
    expect(vi.mocked(rideActivation.disable).mock.calls[0].slice(0, 3)).toEqual(['proximity', { market: 'sao-paulo' }, 'Falha no ensaio']);
  });
});

// Plan DM-06: the car on the map since the accept, by the same panel and a domain of its own.
describe('carro no mapa desde o aceite', () => {
  it('propõe com evidência, no domínio próprio, e diz o que muda', async () => {
    const live = [{ market: 'sao-paulo', enabled: false, evidence_ref: null, valid_until: null, location: true }];
    vi.mocked(rideActivation.overview).mockResolvedValue({ ...overview, domains: [{ domain: 'live_position', label: 'Carro no mapa desde o aceite', live }] } as ActivationOverview);
    vi.mocked(rideActivation.propose).mockResolvedValue({} as never);
    render(
      <MemoryRouter>
        <RideActivation />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Carro no mapa desde o aceite' }));
    const market = within(await screen.findByRole('region', { name: 'Praça sao-paulo' }));
    expect(market.getByText('Desligado: o passageiro vê o carro só depois do embarque.')).toBeInTheDocument();
    fireEvent.change(market.getByLabelText(/evidência/i), { target: { value: 'PAR-2026-06' } });
    fireEvent.change(market.getByLabelText(/validade|válida/i), { target: { value: '2030-01-10T12:00' } });
    fireEvent.submit(market.getByRole('form'));
    await waitFor(() => expect(rideActivation.propose).toHaveBeenCalledTimes(1));
    expect(vi.mocked(rideActivation.propose).mock.calls[0][0]).toMatchObject({ domain: 'live_position', target: { market: 'sao-paulo' }, evidenceRef: 'PAR-2026-06' });
  });
});
