import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import JourneyLeg from '../../pages/mobilidade/JourneyLeg';
import { transitionRide, type RideLeg } from '../../services/rides';

// Every panel of a leg is replaced by a marker: this file checks where each one is mounted, not what it shows.
const { attention } = vi.hoisted(() => ({ attention: {} as Record<string, (waiting: boolean) => void> }));
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: {} }));
vi.mock('../../services/rides', () => ({ transitionRide: vi.fn() }));
vi.mock('../../components/mobility/TripProgress', () => ({ TripProgress: () => <p>painel:progresso</p> }));
vi.mock('../../pages/mobilidade/RideDriverIdentity', () => ({ default: () => <p>painel:motorista</p> }));
vi.mock('../../components/mobility/safety/PickupCue', () => ({ PassengerCue: () => <p>painel:embarque</p> }));
vi.mock('../../components/mobility/safety/RideSafety', () => ({ RideSafety: () => <p>painel:seguranca</p> }));
vi.mock('../../components/mobility/parties/DependentPanel', () => ({ GuardianWatch: () => <p>painel:dependente</p> }));
vi.mock('../../components/mobility/RideAmendmentPanel', () => ({
  RideAmendmentPanel: ({ onAttention }: { onAttention?: (waiting: boolean) => void }) => {
    if (onAttention) attention.amendment = onAttention;
    return <p>painel:alteracoes</p>;
  },
}));
vi.mock('../../components/mobility/modes/ReservePanel', () => ({ default: () => <p>painel:reserva</p> }));
vi.mock('../../components/mobility/modes/ExtensionPanel', () => ({ default: () => <p>painel:extensao</p> }));
vi.mock('../../components/mobility/business/UseVoucher', () => ({ default: () => <p>painel:voucher</p> }));
vi.mock('../../components/mobility/RideOrderPayments', () => ({ RideOrderPayments: () => <p>painel:pagamentos</p> }));
vi.mock('../../components/mobility/RideCheckout', () => ({ RideCheckout: () => <p>painel:cobranca</p> }));
vi.mock('../../components/mobility/ExternalRideApps', () => ({
  default: ({ routeId, leg }: { routeId: string; leg?: boolean }) => <p>painel:outros-aplicativos:{leg ? 'trecho' : 'trajeto'}:{routeId}</p>,
}));
vi.mock('../../components/mobility/RideAftercare', () => ({ RideAftercare: () => <p>painel:pos-viagem</p> }));

const leg = (extra: Partial<RideLeg> = {}): RideLeg => ({
  id: 'trecho-1', seq: 1, status: 'accepted', origin: 'Praça da Sé', destination: 'Avenida Paulista', payer: 'passenger',
  pickup_at: '2026-12-20T15:00:00Z', fare_cents: 3200, fee_cents: 0, driver_cents: 0, extras_cents: 0, limit_cents: 3200,
  driver_id: 'm1', can_cancel: true, can_view_driver_identity: true, ...extra,
});
function show(value: RideLeg, props: Partial<Parameters<typeof JourneyLeg>[0]> = {}) {
  return render(<MemoryRouter><ol>
    <JourneyLeg leg={value} areas={['Centro']} passenger scheduled dependent="Rui" canCancel simulation={false} onChange={() => {}} {...props} />
  </ol></MemoryRouter>);
}
/** The <details> of a section, found by the text of its summary. */
const section = (name: RegExp) => screen.getByText(name, { selector: 'summary' }).closest('details')!;
const inSection = (text: string) => screen.getByText(text).closest('details');

beforeEach(() => {
  vi.clearAllMocks();
  for (const key of Object.keys(attention)) delete attention[key];
});

describe('JourneyLeg: hierarquia dos painéis do trecho', () => {
  it('trecho agendado e aceito: tudo o que aparecia continua montado; progresso, motorista e segurança fora das seções', async () => {
    show(leg());
    for (const name of ['painel:progresso', 'painel:motorista', 'painel:seguranca', 'painel:dependente'])
      expect((await screen.findByText(name)).closest('details')).toBeNull();
    expect(screen.getByText('Praça da Sé → Avenida Paulista')).toBeVisible();
    expect(screen.getByText(/Motorista confirmado/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Cancelar trecho' }).closest('details')).toBeNull();
    const change = section(/^Alterar viagem/);
    expect(inSection('painel:alteracoes')).toBe(change);
    // The reservation and the hourly block are read without opening a section, as before the sections existed.
    expect((await screen.findByText('painel:reserva')).closest('details')).toBeNull();
    expect((await screen.findByText('painel:extensao')).closest('details')).toBeNull();
    expect(inSection('painel:pagamentos')).toBe(section(/^Pagamento/));
    expect(inSection('painel:pos-viagem')).toBe(section(/^Ajuda com o trecho/));
    // Nothing asks for attention on this leg: the three groups start closed, with their panels mounted.
    for (const group of screen.getAllByRole('group')) expect(group).not.toHaveAttribute('open');
    expect(screen.getAllByRole('group')).toHaveLength(3);
    // Panels that belong to other moments of the leg stay out, as before.
    for (const name of ['painel:embarque', 'painel:voucher', 'painel:cobranca']) expect(screen.queryByText(name)).toBeNull();
  });

  it('motorista a caminho: o combinado de embarque fica visível, fora das seções; a reserva sai e a extensão fica', async () => {
    show(leg({ status: 'arriving' }));
    expect(screen.getByText('painel:embarque').closest('details')).toBeNull();
    expect(screen.getByText('painel:seguranca').closest('details')).toBeNull();
    expect((await screen.findByText('painel:extensao')).closest('details')).toBeNull();
    expect(screen.queryByText('painel:reserva')).toBeNull();
  });

  it('trecho concluído com voucher: pagamento e pós-viagem começam abertos, com voucher, cobrança e recibo dentro', async () => {
    show(leg({
      status: 'completed',
      funding: { kind: 'voucher', mandate_kind: null, role: 'rider', account_id: 'c1', account_name: 'Acme' },
    }));
    const payment = section(/^Pagamento/);
    expect(payment).toHaveAttribute('open');
    expect((await screen.findByText('painel:voucher')).closest('details')).toBe(payment);
    expect(inSection('painel:pagamentos')).toBe(payment);
    expect(inSection('painel:cobranca')).toBe(payment);
    const after = section(/^Depois da viagem/);
    expect(after).toHaveAttribute('open');
    expect(inSection('painel:pos-viagem')).toBe(after);
    expect(section(/^Alterar viagem/)).not.toHaveAttribute('open');
    expect(inSection('painel:alteracoes')).toBe(section(/^Alterar viagem/));
    for (const name of ['painel:reserva', 'painel:extensao', 'painel:embarque']) expect(screen.queryByText(name)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancelar trecho' })).toBeNull();
  });

  it('quem não é o passageiro e sem agendamento: sem segurança, combinado, reserva nem dependente', () => {
    show(leg({ status: 'arriving', can_view_driver_identity: false }), { passenger: false, scheduled: false, dependent: undefined });
    for (const name of ['painel:seguranca', 'painel:embarque', 'painel:reserva', 'painel:dependente', 'painel:motorista'])
      expect(screen.queryByText(name)).toBeNull();
    expect(screen.getByText('painel:progresso')).toBeVisible();
  });

  it('“Alterar viagem” abre quando um painel avisa que há decisão pendente, e a pessoa pode fechar', () => {
    show(leg());
    const change = section(/^Alterar viagem/);
    expect(change).not.toHaveAttribute('open');
    act(() => attention.amendment(true));
    expect(change).toHaveAttribute('open');
    expect(within(change).getByText(/aguarda sua decisão/)).toBeInTheDocument();
    // Closing it by hand holds while the same decision is still pending.
    act(() => {
      change.open = false;
      fireEvent(change, new Event('toggle'));
    });
    expect(change).not.toHaveAttribute('open');
    act(() => attention.amendment(false));
    expect(within(change).queryByText(/aguarda sua decisão/)).toBeNull();
  });

  it('o cancelamento continua chamando a mesma transição do trecho', async () => {
    vi.mocked(transitionRide).mockResolvedValue(undefined as never);
    const onChange = vi.fn();
    show(leg(), { onChange });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar trecho' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento do trecho' }));
    await screen.findByRole('button', { name: 'Cancelar trecho' });
    expect(transitionRide).toHaveBeenCalledWith('trecho-1', 'cancelled', expect.any(String));
    expect(onChange).toHaveBeenCalled();
  });

  it('busca encerrada sem motorista: os outros aplicativos aparecem para o passageiro, pelo trecho, só com a lista ligada', async () => {
    const ended = leg({ status: 'requested', driver_id: null, dispatch_state: 'no_driver' });
    const view = show(ended, { otherApps: true, dependent: undefined });
    expect(screen.getByText(/A busca terminou sem motorista disponível/)).toBeVisible();
    expect((await screen.findByText('painel:outros-aplicativos:trecho:trecho-1')).closest('details')).toBeNull();
    view.unmount();
    // Switched off, another viewer, or a search still running: nothing of other apps
    for (const [value, props] of [
      [ended, { dependent: undefined }],
      [ended, { otherApps: true, dependent: undefined, passenger: false }],
      // A leg that carries a dependent has its parties arranged here: no other app
      [ended, { otherApps: true, dependent: 'Rui' }],
      [leg({ status: 'requested', driver_id: null, dispatch_state: 'waiting' }), { otherApps: true, dependent: undefined }],
      [leg(), { otherApps: true, dependent: undefined }],
    ] as const) {
      const other = show(value, props);
      await screen.findByText('painel:progresso');
      expect(screen.queryByText(/painel:outros-aplicativos/)).toBeNull();
      other.unmount();
    }
  });
});
