import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Statement } from '../../components/mobility/RideOrderDesk';
import { rideOrders } from '../../services/rideOrders';

vi.mock('../../services/rideOrders', () => ({ rideOrders: { statement: vi.fn(), commissionCash: vi.fn() } }));

// What the statement answers for one trip in cash, in four moments. A tip nobody paid yet is counted in the balance and is
// not money the driver received, so the form follows `driver_debt`: what public.admin_settle_ride_cash_commission can receive.
const cash = { has_cash: true, received: 3309, funded: 0, refunded: 0, processor: 0, commission: 300, driver_paid: 0, cash_received: 3309, driver_recovered: 0 };

it.each([
  ['com a comissão em aberto', { ...cash, gross: 3309, receivable: 0, driver_balance: -300, driver_debt: 300 }, true],
  ['com a comissão e uma gorjeta maior em aberto', { ...cash, gross: 5309, receivable: 2000, driver_balance: 1700, driver_debt: 300 }, true],
  ['com a comissão recebida e a gorjeta em aberto', { ...cash, gross: 5309, receivable: 2000, driver_balance: 2000, driver_debt: 0 }, false],
  ['com um banco que ainda não manda esse valor', { ...cash, gross: 3309, receivable: 0, driver_balance: -300 }, false],
])('a operação concilia a comissão em dinheiro só enquanto ela é devida: %s', async (_, answer, shown) => {
  vi.mocked(rideOrders.statement).mockResolvedValue(answer as never);
  render(<Statement leg="trecho" operator refresh={() => {}} />);
  await screen.findByText('Saldo com o motorista');
  expect(screen.queryAllByRole('button', { name: 'Conciliar comissão recebida', hidden: true })).toHaveLength(shown ? 1 : 0);
});
