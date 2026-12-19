import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import QRCode from 'qrcode';
import Ponto from '../../components/plantoes/Ponto';
import ToastProvider from '../../components/ui/ToastProvider';
import Fechamento from '../../components/plantoes/Fechamento';
import { attendanceCsv, workedMinutes } from '../../components/plantoes/attendance';
import { attendanceAction, clockByLocation, type AttendanceShift } from '../../services/teamAttendance';

const { rpc, consent, locate } = vi.hoisted(() => ({ rpc: vi.fn(), consent: vi.fn(), locate: vi.fn() }));
vi.mock('../../services/client', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/client')>(), db: () => ({ rpc }),
}));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ authUser: { id: 'person' } }) }));
vi.mock('../../services/account', () => ({ recordConsent: consent }));
vi.mock('../../platform/geolocation', () => ({ locate }));

const shift: AttendanceShift = {
  id: 'night', team_id: 't1', team_name: 'Hospital', unit: 'Centro', sector: 'Emergência', occupation_slug: 'intensivista',
  provider_id: 'person', provider_name: 'Ana', status: 'confirmed', manager: false,
  starts_at: '2030-01-02T23:00:00Z', ends_at: '2030-01-03T11:00:00Z',
  rate_cents: 51200, fee_cents: 5120, intermediated: true, radius_m: 100, marks: [],
  validated_at: null, closed_at: null, booking_id: null, booking_status: null,
};
const completed: AttendanceShift = {
  ...shift, status: 'completed', manager: true, validated_at: '2030-01-03T12:00:00Z',
  marks: [
    { kind: 'in', method: 'manual', reason: 'Texto privado', attachment: true, worked_at: shift.starts_at },
    { kind: 'out', method: 'gps', reason: null, attachment: false, worked_at: '2030-01-03T11:10:00Z' },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  rpc.mockResolvedValue({ data: { user_id: 'person', shifts: [shift, completed] }, error: null });
  locate.mockResolvedValue({ coords: { lat: -23.55, lng: -46.66 } });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Ponto de equipe', () => {
  it('só usa a posição após escolha e consentimento', async () => {
    const user = userEvent.setup();
    const refresh = vi.fn();
    render(<MemoryRouter><ToastProvider><Ponto manager={false} refresh={refresh}/></ToastProvider></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'GPS' }));
    expect(consent).not.toHaveBeenCalled();
    expect(locate).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Autorizar e registrar entrada' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(consent).toHaveBeenCalledWith('person', 'location', true);
    expect(consent.mock.invocationCallOrder[0]).toBeLessThan(locate.mock.invocationCallOrder[0]);
    expect(rpc).toHaveBeenCalledWith('team_attendance_action', { p_action: 'mark',
      p_data: { method: 'gps', shift_id: 'night', kind: 'in', lat: -23.55, lng: -46.66 } });
  });
  it('não envia ponto quando o dispositivo nega a localização', async () => {
    locate.mockResolvedValue({ coords: null, error: 'Sem permissão' });
    await expect(clockByLocation('night', 'in', 'person')).rejects.toThrow('Sem permissão');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('decodifica a foto do QR localmente e transmite só o código e a marcação', async () => {
    const code = '61a6296e-9788-42f1-9d29-2d5694d28543';
    const modules = QRCode.create('workeasy:ponto:' + code).modules;
    const size = (modules.size + 8) * 5;
    const data = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < modules.size * 5; y++) {
      for (let x = 0; x < modules.size * 5; x++) {
        if (modules.get(Math.floor(y / 5), Math.floor(x / 5))) {
          const pixel = ((y + 20) * size + x + 20) * 4;
          data.fill(0, pixel, pixel + 3);
        }
      }
    }
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: size, height: size, close }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(), getImageData: () => ({ width: size, height: size, data }),
    } as unknown as CanvasRenderingContext2D);
    const user = userEvent.setup();
    render(<MemoryRouter><ToastProvider><Ponto manager={false} refresh={vi.fn()}/></ToastProvider></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'QR Code' }));
    const control = screen.getByLabelText('Fotografar QR Code');
    expect(control.getAttribute('capture')).toBe('environment');
    fireEvent.change(control, { target: { files: [new File(['foto'], 'foto.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('team_attendance_action', {
      p_action: 'mark', p_data: { method: 'qr', shift_id: 'night', kind: 'in', code },
    }));
    expect(close).toHaveBeenCalledOnce();
    expect(locate).not.toHaveBeenCalled();
  });
  it('retorna uma mensagem em português quando o código vence', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'expired_qr' } });
    await expect(attendanceAction('mark', 'night')).rejects.toThrow('QR Code venceu');
  });
});

describe('Fechamento de equipe', () => {
  it('fecha somente depois da confirmação, sem aceitar valores enviados pelo cliente', async () => {
    const user = userEvent.setup();
    const refresh = vi.fn();
    render(<MemoryRouter><ToastProvider><Fechamento manager refresh={refresh}/></ToastProvider></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Fechar plantão' }));
    expect(rpc).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Confirmar fechamento' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(rpc).toHaveBeenCalledWith('team_attendance_action', {
      p_action: 'close', p_data: { shift_id: 'night' },
    });
  });
  it('separa horários trabalhados e preço fixo, neutraliza fórmulas e preserva o sigilo da justificativa', () => {
    const csv = attendanceCsv([{ ...completed, closed_at: completed.validated_at, provider_name: '=2+2', team_name: 'A;"B"' }]);
    expect(workedMinutes(completed)).toBe(730);
    expect(csv).toContain('12h10');
    expect(csv).toContain('512,00;512,00;51,20;460,80');
    expect(csv).toContain("'=2+2");
    expect(csv).toContain('"A;""B"""');
    expect(csv).not.toContain('Texto privado');
  });
});
