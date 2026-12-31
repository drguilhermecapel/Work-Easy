import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Wallet } from '../../components/mobility/RideOrderDesk';
import { rideOrders } from '../../services/rideOrders';

vi.mock('../../services/rideOrders', () => ({ rideOrders: { termsWallet: vi.fn(), withdraw: vi.fn(), transfer: vi.fn() } }));

// The wallet of the driver says how much of it waits for a decision, and what can be withdrawn is only the rest.
const wallet = { available: 1709, fee: 30, limit: 5000, withdrawals: [] };

describe('Carteira do motorista com valor em revisão', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(rideOrders.termsWallet).mockResolvedValue({ time: 'No mesmo dia', fee: 30, limit: 5000 });
  });

  it('mostra o valor em revisão ao lado do saldo que pode ser sacado', async () => {
    render(<Wallet wallet={{ ...wallet, disputed: 3309 }} refresh={() => {}} />);
    expect(await screen.findByText(/Prazo bancário: No mesmo dia/)).toBeInTheDocument();
    expect(screen.getByText(/^Saldo disponível/)).toHaveTextContent(/17,09/);
    expect(screen.getByText(/^Em revisão/)).toHaveTextContent(/33,09, fora desse saldo.*Se a decisão for a seu favor, esse valor deixa de ser descontado do saldo/);
  });

  it.each([
    ['sem valor em revisão', { ...wallet, disputed: 0 }],
    ['com um banco que ainda não manda esse valor', wallet],
  ])('não mostra a frase %s', async (_, value) => {
    render(<Wallet wallet={value} refresh={() => {}} />);
    expect(await screen.findByText(/Prazo bancário/)).toBeInTheDocument();
    expect(screen.queryByText(/Em revisão/)).not.toBeInTheDocument();
  });

  it('explica por que nada pode ser sacado enquanto o provedor revisa um pagamento', async () => {
    const value = { ...wallet, available: 0, disputed: 0, review: true };
    const { rerender } = render(<Wallet wallet={value} refresh={() => {}} />);
    expect(await screen.findByText(/Prazo bancário/)).toBeInTheDocument();
    expect(screen.getByText(/^Um pagamento está em revisão com o provedor/)).toHaveTextContent(/nenhum valor pode ser sacado/);
    rerender(<Wallet wallet={{ ...value, review: false }} refresh={() => {}} />);
    expect(screen.queryByText(/em revisão com o provedor/)).not.toBeInTheDocument();
  });

  it('confere o saque pelo saldo disponível, sem o valor em revisão', async () => {
    const user = userEvent.setup();
    render(<Wallet wallet={{ ...wallet, disputed: 3309 }} refresh={() => {}} />);
    const amount = await screen.findByRole('textbox', { name: 'Valor bruto do saque (R$)' });
    const check = screen.getByRole('button', { name: 'Conferir valor líquido' });
    await user.type(amount, '17,10');
    await user.click(check);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Confirmar saque/ })).not.toBeInTheDocument();
    await user.clear(amount);
    await user.type(amount, '17,09');
    await user.click(check);
    expect(await screen.findByText(/líquido R.*16,79/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Confirmar saque/ })).toBeInTheDocument();
  });
});
