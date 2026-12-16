import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { AuthContextType } from '../../contexts/AuthContext';
import { MOCK_PROVIDERS } from '../../constants';
import { UserType } from '../../types';
import ToastProvider from '../../components/ui/ToastProvider';

// The demo screens ask and tell through ConfirmDialog and the toast region, never through
// window.alert or window.confirm (which block the page and cannot be styled or announced).

const persona = { id: 'u', name: 'Pessoa', type: UserType.CLIENT, isHealthProfessional: false };
const account = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => account.current }));

const { default: DoctorProfile } = await import('../../pages/DoctorProfile');
const { default: TeleconsultationRoom } = await import('../../pages/TeleconsultationRoom');

const as = (patch: Partial<typeof persona> = {}) => {
  account.current = { mode: 'demo', user: { ...persona, ...patch }, switchRole: () => {}, isAuthenticated: true, loading: false } as AuthContextType;
};

const screenAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path="/doctor/:id" element={<DoctorProfile />} />
          <Route path="/teleconsultation/:sessionId" element={<TeleconsultationRoom />} />
          <Route path="/dashboard" element={<p>Painel de demonstração</p>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );

const native = () => ({
  alert: vi.spyOn(window, 'alert').mockImplementation(() => {}),
  confirm: vi.spyOn(window, 'confirm').mockImplementation(() => true),
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('demo doctor profile', () => {
  const doctor = MOCK_PROVIDERS.find(provider => provider.medicalInfo)!;

  it('asks before booking in a dialog, and cancelling leaves the page as it was', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 6, 0));
    const spies = native();
    as();
    screenAt(`/doctor/${doctor.id}`);

    fireEvent.click(screen.getByRole('button', { name: '08:00' }));
    const dialog = screen.getByRole('dialog', { name: 'Agendar consulta?' });
    expect(dialog).toHaveTextContent(`Consulta com ${doctor.name} às 08:00`);
    expect(dialog).toHaveTextContent('nenhum agendamento real é feito');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Painel de demonstração')).toBeNull();
    expect(spies.alert).not.toHaveBeenCalled();
    expect(spies.confirm).not.toHaveBeenCalled();
  });

  it('says that nothing was booked after the confirmation, on the next screen', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 6, 0));
    const spies = native();
    as();
    screenAt(`/doctor/${doctor.id}`);

    fireEvent.click(screen.getByRole('button', { name: '08:00' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Agendar' }));

    expect(screen.getByText('Painel de demonstração')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Demonstração: nenhum agendamento real foi feito.');
    expect(spies.alert).not.toHaveBeenCalled();
    expect(spies.confirm).not.toHaveBeenCalled();
  });
});

describe('demo teleconsultation room', () => {
  it('asks before leaving the call, and only the confirmation leaves', () => {
    const spies = native();
    as();
    screenAt('/teleconsultation/demo');

    fireEvent.click(screen.getByRole('button', { name: 'Encerrar chamada' }));
    const dialog = screen.getByRole('dialog', { name: 'Sair da consulta?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Painel de demonstração')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Encerrar chamada' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sair' }));
    expect(screen.getByText('Painel de demonstração')).toBeInTheDocument();
    expect(spies.confirm).not.toHaveBeenCalled();
  });

  it('reminds a health professional of the record before ending', () => {
    as({ type: UserType.PROVIDER, isHealthProfessional: true });
    screenAt('/teleconsultation/demo');

    fireEvent.click(screen.getByRole('button', { name: 'Encerrar chamada' }));
    expect(screen.getByRole('dialog', { name: 'Encerrar o atendimento?' })).toHaveTextContent('Confira antes se o registro do atendimento foi salvo.');
  });

  it('sends a provider outside health back with a message instead of a blocking alert', () => {
    const spies = native();
    as({ type: UserType.PROVIDER });
    screenAt('/teleconsultation/demo');

    expect(screen.getByText('Painel de demonstração')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Área restrita a profissionais de saúde.');
    expect(spies.alert).not.toHaveBeenCalled();
  });
});

describe('screens of the app', () => {
  it('never call window.alert, window.confirm or window.prompt, nor a bare one with a literal message', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { join, resolve } = await import('node:path');
    const root = resolve(__dirname, '../..');
    const sources = ['pages', 'components'].flatMap(folder =>
      readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
        .filter(name => /\.tsx?$/.test(name))
        .map(name => join(folder, name)),
    );
    expect(sources.length).toBeGreaterThan(200);
    // A call on window, or a bare call whose first argument is a string literal (a local helper
    // named `alert` that takes a variable, as in the ride activation panels, is not a native dialog)
    const nativeDialog = /\bwindow\.(alert|confirm|prompt)\(|(?<![.\w])(alert|confirm|prompt)\(\s*["'`]/;
    const offenders = sources.filter(path => nativeDialog.test(readFileSync(join(root, path), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
