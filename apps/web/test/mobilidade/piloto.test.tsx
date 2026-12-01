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
