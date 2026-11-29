import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FleetReceivingPanel from '../../pages/admin/rideActivation/FleetReceivingPanel';
import type { ActivationOverview } from '../../services/rideActivation';
import { expectAccessibleScreen } from '../a11y/contract';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: { rpc } }));
const account = 'bc7369cb-b074-446c-b694-30bf2cfe5fe4';
const wallet = 'ace34a2e-7a57-492d-ad58-c949f55d1dc1';
const authorization = 'cf74dd6d-04b8-4312-828b-fe884e02e44a';
const overview: ActivationOverview = {
  environment: 'simulation', active_admins: 2, pending: [], decisions: [], stops: [],
  readiness: { area_quote: false, area_dispatch: false, area_monetization: false, modality_car: false, finance_release: false, safety_policy: false },
  finance_release: { enabled: false, evidence_ref: null, until_at: null },
  domains: [{ domain: 'fleet_receiving', label: 'Recebimento da frota', live: {
    accounts: [{ id: account, name: 'Frota A', verified: true }, { id: 'unverified', name: 'Frota B', verified: false }],
    authorizations: [{ id: authorization, version: 1, account_id: account, account_name: 'Frota A', wallet_id: wallet,
      contract_ref: 'CTR-1', ownership_ref: 'TIT-1', psp_ref: 'PSP-1', fiscal_ref: 'FIS-1', evidence_ref: 'EV-1',
      valid_until: '2090-01-01T00:00:00Z', revoked_at: null, active: true }],
  } }],
};
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
function fill() {
  type('Frota', account);
  type('Carteira Asaas da frota', wallet.toUpperCase());
  type('Referência do contrato de recebimento', ' CTR-2 ');
  type('Referência da titularidade da carteira', 'TIT-2');
  type('Referência do credenciamento para split', 'PSP-2');
  type('Referência da definição fiscal', 'FIS-2');
  type('Referência da evidência', 'EV-2');
  type('Validade (horário de São Paulo)', '2030-01-10T12:00');
}
beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: { id: 'proposal', changed: true }, error: null }); });

describe('recebimento da frota · interface e RPC reais do serviço', () => {
  it('envia exatamente a proposta, as evidências e a validade, sem habilitar portões', async () => {
    const reload = vi.fn();
    const { container } = render(<FleetReceivingPanel overview={overview} reload={reload} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_ride_activation_propose', {
      p_key: expect.stringMatching(/^[0-9a-f-]{36}$/), p_domain: 'fleet_receiving', p_target: { account_id: account },
      p_payload: { wallet_id: wallet, contract_ref: 'CTR-2', ownership_ref: 'TIT-2', psp_ref: 'PSP-2', fiscal_ref: 'FIS-2' },
      p_evidence_ref: 'EV-2', p_valid_until: '2030-01-10T15:00:00.000Z',
    }));
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Proposta de recebimento da frota enviada/)).toHaveTextContent(/outro administrador financeiro ativo aprovar/);
    expect(reload).toHaveBeenCalled();
    expect(screen.getByText(/Cada compromisso guarda sua carteira/)).toBeVisible();
    expectAccessibleScreen(container);
  });

  it('bloqueia conta não conferida, carteira inválida e referências ausentes', () => {
    render(<FleetReceivingPanel overview={overview} reload={vi.fn()} />);
    expect(screen.getByRole('option', { name: /Frota B/ })).toBeDisabled();
    const form = screen.getByRole('form', { name: 'Propor recebimento da frota' });
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(/frota com conferência válida/);
    type('Frota', account);
    type('Carteira Asaas da frota', 'carteira-escolhida');
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(/8-4-4-4-12/);
    type('Carteira Asaas da frota', wallet);
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(/definição fiscal/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('revoga a autorização identificada, com motivo, sem escolher outra carteira', async () => {
    render(<FleetReceivingPanel overview={overview} reload={vi.fn()} />);
    const form = screen.getByRole('form', { name: 'Desligar ou encurtar o recebimento de Frota A, versão 1' });
    fireEvent.change(within(form).getByLabelText(/Motivo/), { target: { value: 'Retirada do credenciamento' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Desligar' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_ride_activation_disable', {
      p_key: expect.any(String), p_domain: 'fleet_receiving', p_target: { account_id: account, authorization_id: authorization },
      p_reason: 'Retirada do credenciamento',
    }));
  });

  it('mantém a chave após falha e exibe a recusa do servidor em linguagem de operação', async () => {
    rpc.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ data: null, error: { message: 'ride_fleet_receiving_required', code: 'P0001' } });
    render(<FleetReceivingPanel overview={overview} reload={vi.fn()} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(rpc.mock.calls[1]).toEqual(rpc.mock.calls[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent(/autorização válida para receber nesta carteira e neste contrato/);
  });
});
