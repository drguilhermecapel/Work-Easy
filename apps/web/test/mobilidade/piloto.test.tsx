import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import RidePilot from '../../pages/admin/RidePilot';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../services/client', () => ({ db: () => ({ rpc }) }));

it('mantém a solicitação em conciliação ao incluir outro elegível', async () => {
  rpc.mockImplementation(async (name: string) => ({
    error: null,
    data: name === 'ride_pilot_report' ? { environment: 'simulation', rows: [] } : 'offer',
  }));
  render(<RidePilot />);
  const enrollment = within(screen.getByRole('form', { name: 'Incluir antes da oferta' }));
  const closing = within(screen.getByRole('form', { name: 'Encerrar após conciliação' }));
  const referenceLabel = /Referência da solicitação/;
  const first = '10000000-0000-4000-8000-000000000001';
  const second = '10000000-0000-4000-8000-000000000002';

  fireEvent.change(enrollment.getByLabelText(referenceLabel), { target: { value: first } });
  fireEvent.change(enrollment.getByLabelText(/Grupo comparável/), { target: { value: 'Corredor de ensaio' } });
  fireEvent.click(enrollment.getByRole('button', { name: 'Registrar elegibilidade' }));
  await waitFor(() => expect(closing.getByLabelText(referenceLabel)).toHaveValue(first));

  fireEvent.change(enrollment.getByLabelText(referenceLabel), { target: { value: second } });
  fireEvent.click(enrollment.getByRole('button', { name: 'Registrar elegibilidade' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('ride_enroll', expect.objectContaining({ p_reference: second })));
  await waitFor(() => expect(closing.getByRole('button')).toBeEnabled());
  expect(closing.getByLabelText(referenceLabel)).toHaveValue(first);
  fireEvent.change(closing.getByLabelText(/Contribuição conciliada/), { target: { value: '-1.23' } });
  fireEvent.change(closing.getByLabelText('Minutos de suporte'), { target: { value: '5' } });
  fireEvent.click(closing.getByRole('button', { name: 'Registrar desfecho' }));
  await screen.findByText('Desfecho registrado.');
  expect(rpc).toHaveBeenCalledWith('ride_close_observation', {
    p_reference: first, p_completed: false, p_margin_cents: -123, p_support_minutes: 5,
  });
});

it('exibe o resultado de dois meses na mesma janela e deixa o histórico mensal disponível', async () => {
  const result = {
    market: 'public', stratum: 'Corredor de ensaio', arm: 'public',
    eligible: 2, closed: 2, completed: 1, cents_per_eligible: -100, minutes_per_eligible: 7,
  };
  rpc.mockResolvedValue({
    error: null,
    data: {
      environment: 'live',
      rows: [{ ...result, month: '2030-01-01', eligible: 1 }, { ...result, month: '2030-02-01', eligible: 1 }],
      windows: [{ starts_at: '2030-01-20T12:00:00Z', ends_at: '2030-02-17T12:00:00Z', rows: [result] }],
    },
  });
  render(<RidePilot />);
  const window = await screen.findByRole('heading', { name: /20\/01\/2030,? 09:00 a 17\/02\/2030,? 09:00/ });
  expect(within(window.closest('section')!).getByText(/2 elegíveis.*1 concluídos/)).toBeInTheDocument();
  expect(within(window.closest('section')!).getByText(/7 min de suporte por elegível/)).toBeInTheDocument();
  const monthly = screen.getByText('Resultados mensais').closest('details')!;
  expect(monthly.open).toBe(false);
  expect(within(monthly).getByText(/2030-01-01.*Corredor de ensaio/)).toBeInTheDocument();
  expect(within(monthly).getByText(/2030-02-01.*Corredor de ensaio/)).toBeInTheDocument();
});
