import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cadastro as t } from '../../copy/corrida/cadastro';
import { documentos } from '../../copy/trabalho/documentos';
import { previsao } from '../../copy/trabalho/previsao';
import { kit } from '../../copy/comum/kit';
import { simpleButton } from '../../components/ui/classes';
import { dayInWords } from '../../lib/dayInWords';
import { missingPhoto, PHOTOS } from '../../pages/motorista/signupSteps';
import type { DossierDue, DriverDossier, DriverFileKind } from '../../services/driverDossier';
import { expectAccessibleScreen } from '../a11y/contract';
import { panel } from './fixtures';

// Plan DM-11: one question per step, a server that remembers, and only the refused document sent again.
const world = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  calls: [] as { name: string; args?: Record<string, unknown> }[],
  uploads: [] as string[],
  picked: null as File | null,
  uploaded: (() => {}) as (kind: string) => void,
}));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ authUser: { id: 'driver-a' }, isAuthenticated: true, loading: false, mode: 'backend' }) }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../lib/imageMetadata', async importOriginal => ({ ...(await importOriginal<typeof import('../../lib/imageMetadata')>()), stripImageMetadata: async (file: File) => file }));
vi.mock('../../platform/files', () => ({ pickFile: async () => world.picked, captureFile: async () => world.picked }));
vi.mock('../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => {
      world.calls.push({ name, args });
      const answer = world.answers[name];
      return answer instanceof Error ? { data: null, error: { message: answer.message } } : { data: typeof answer === 'function' ? answer(args) : answer ?? null, error: null };
    },
    functions: { invoke: async (_name: string, { body }: { body: FormData }) => {
      const kind = String(body.get('kind'));
      world.uploads.push(kind);
      world.uploaded(kind);
      return { data: { ok: true, data: { id: 'arquivo-' + kind } }, error: null };
    } },
  }),
}));
const { default: Signup } = await import('../../pages/motorista/Signup');

const files = (...kinds: readonly DriverFileKind[]) => kinds.map(kind => ({ id: 'arquivo-' + kind, kind }));
const dossier = (extra: Partial<DriverDossier> = {}): DriverDossier => ({
  id: 'ficha', status: 'draft', name: 'Nome Fictício', plate: 'ABC1D23', model: 'Sedã Teste', color: 'silver', number: 'TESTE-1', reason: null, files: [], ...extra,
});
const due = (extra: Partial<DossierDue> = {}): DossierDue => ({ due_on: null, late: false, refused: [], can_reopen: false, ...extra });
const server = (current: DriverDossier | null, answer: DossierDue | null = null, driver = 'pending') => Object.assign(world.answers, {
  ride_dashboard: panel({ simulation: false }, { status: driver }),
  ride_dossier: { open: true, version: 'v1', retention_days: 30, dossier: current },
  ride_dossier_due: answer,
});
const called = (name: string) => world.calls.filter(call => call.name === name).map(call => call.args);
const open = (state?: object) => render(<MemoryRouter initialEntries={[{ pathname: '/motorista/cadastro', state }]}><Routes>
  <Route path="/motorista/cadastro" element={<Signup />} /><Route path="*" element={<p>tela de dirigir</p>} />
</Routes></MemoryRouter>);
const question = (name: string) => screen.findByRole('heading', { level: 2, name });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const mains = () => screen.getAllByRole('button').filter(item => simpleButton.split(' ').every(name => item.classList.contains(name)));
const photo = (type = 'image/jpeg', size = 10) => new File([new Uint8Array(size)], 'foto', { type });
const sendPhoto = async () => {
  press(documentos.arquivo);
  await screen.findByAltText(documentos.previa);
  press(documentos.usar);
};

beforeEach(() => {
  localStorage.clear();
  Object.assign(world, { answers: { ride_reopen_dossier: true, ride_submit_dossier: true }, calls: [], uploads: [], picked: photo(), uploaded: () => {} });
  Object.assign(URL, { createObjectURL: () => 'blob:foto', revokeObjectURL: () => undefined });
});

describe('os dados, uma pergunta por tela', () => {
  it('vai do carro ao aceite e só então grava tudo', async () => {
    server(null);
    Object.assign(world.answers, { ride_dashboard: { ...panel({ simulation: false }), driver: null }, ride_apply_driver: {}, ride_begin_dossier: 'ficha', ride_set_vehicle_color: true });
    open();
    const next = () => press(kit.next);
    const type = async (title: string, value: string) => {
      await question(title);
      expect(mains()).toHaveLength(1);
      expect(document.querySelectorAll('input')).toHaveLength(1);
      expectAccessibleScreen();
      fireEvent.change(screen.getByLabelText(title), { target: { value } });
      next();
    };
    await question(t.autorizacao);
    expect(screen.getByText(kit.progress(1, 8))).toBeVisible();
    next();
    expect(screen.getByText(t.falta.autorizacao)).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: t.aindaNaoTenho }));
    expect(screen.getByText(t.semAutorizacao[0])).toBeVisible();
    next();
    expect(screen.getByText(t.falta.semAutorizacao)).toBeVisible();
    expectAccessibleScreen();
    fireEvent.click(screen.getByRole('radio', { name: t.jaTenho }));
    expect(screen.queryByText(t.semAutorizacao[0])).not.toBeInTheDocument();
    next();
    await question(t.carro);
    next();
    await type(t.nome, 'Nome Fictício');
    await type(t.numero, 'TESTE-1');
    await type(t.modelo, 'Sedã Teste');
    await question(t.placa);
    const plate = screen.getByLabelText(t.placa);
    fireEvent.change(plate, { target: { value: '1234567' } });
    expect(plate).toHaveAccessibleDescription(expect.stringContaining(t.placaErrada));
    // Too early: the button says what is missing and the screen stays
    next();
    expect(screen.getByText(t.falta.plate)).toBeVisible();
    fireEvent.change(plate, { target: { value: 'abc-1d23' } });
    expect(plate).toHaveValue('ABC1D23');
    next();
    await question(t.cor);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t.cor.replace('?', '\\?')) }));
    fireEvent.click(await screen.findByRole('button', { name: 'Prata' }));
    next();
    await question(t.uso);
    expect(called('ride_begin_dossier')).toEqual([]);
    press(t.salvar);
    expect(screen.getByText(t.falta.uso)).toBeVisible();
    expect(called('ride_begin_dossier')).toEqual([]);
    fireEvent.click(screen.getByRole('checkbox'));
    server(dossier());
    press(t.salvar);
    await question(t.fotos.driver_photo.nome);
    expect(called('ride_apply_driver')).toEqual([{ p_vehicle: 'compact' }]);
    expect(called('ride_begin_dossier')).toEqual([{ p_name: 'Nome Fictício', p_plate: 'ABC1D23', p_model: 'Sedã Teste', p_number: 'TESTE-1', p_version: 'v1' }]);
    expect(called('ride_set_vehicle_color')).toEqual([{ p_dossier: 'ficha', p_color: 'silver' }]);
    // Nothing of the person stays in the browser after it is on the server
    expect(JSON.stringify(localStorage)).not.toContain('ABC1D23');
  });

  it('sair e voltar mantém a pergunta e a resposta', async () => {
    server(null);
    const first = open();
    await question(t.autorizacao);
    fireEvent.click(screen.getByRole('radio', { name: t.jaTenho }));
    press(kit.next);
    await question(t.carro);
    press(kit.next);
    fireEvent.change(await screen.findByLabelText(t.nome), { target: { value: 'Nome Fictício' } });
    first.unmount();
    open();
    await question(t.nome);
    expect(screen.getByLabelText(t.nome)).toHaveValue('Nome Fictício');
  });

  it('no ensaio pede só o carro', async () => {
    Object.assign(world.answers, { ride_dashboard: { ...panel(), driver: null }, ride_apply_driver: {} });
    open();
    await question(t.carro);
    world.answers.ride_dashboard = panel({}, { status: 'pending' });
    press(t.enviarCarro);
    await question(t.analise);
    expect(world.calls.map(call => call.name)).not.toContain('ride_dossier');
  });
});

describe('uma foto por tela', () => {
  it('cada foto aceita abre a próxima, e voltar mostra a que já foi enviada', async () => {
    const current = dossier();
    server(current);
    world.uploaded = kind => server({ ...current, files: files(kind as DriverFileKind) });
    open();
    await question(t.fotos.driver_photo.nome);
    expect(screen.getByText(t.foto(1, 7))).toBeVisible();
    expectAccessibleScreen();
    await sendPhoto();
    await question(t.fotos.driver_license.nome);
    expect(world.uploads).toEqual(['driver_photo']);
    await waitFor(() => expect(called('ride_dossier')).toHaveLength(2));
    press(t.voltar);
    await question(t.fotos.driver_photo.nome);
    expect(await screen.findByText(t.enviada)).toBeVisible();
    press(t.continuar);
    await question(t.fotos.driver_license.nome);
    expect(world.uploads).toEqual(['driver_photo']);
  });

  it.each([['formato', photo('application/pdf'), t.tipoErrado], ['tamanho', photo('image/png', 8 * 1024 * 1024 + 1), t.grande]])(
    'arquivo de %s errado mostra o erro junto do botão e não envia', async (_name, file, message) => {
      server(dossier());
      world.picked = file;
      open();
      await question(t.fotos.driver_photo.nome);
      press(documentos.arquivo);
      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.getByRole('button', { name: documentos.arquivo })).toHaveAccessibleDescription(message);
      expect(world.uploads).toEqual([]);
    });

  it('uma foto grande do celular não é recusada: o envio diminui a foto', async () => {
    const current = dossier();
    server(current);
    world.uploaded = kind => server({ ...current, files: files(kind as DriverFileKind) });
    world.picked = photo('image/jpeg', 8 * 1024 * 1024 + 1);
    open();
    await question(t.fotos.driver_photo.nome);
    await sendPhoto();
    await question(t.fotos.driver_license.nome);
    expect(world.uploads).toEqual(['driver_photo']);
  });

  it('retoma na foto que falta e envia só depois da conferência', async () => {
    const current = dossier({ files: files(...PHOTOS.slice(0, 6)) });
    server(current);
    world.uploaded = () => server({ ...current, files: files(...PHOTOS) });
    open();
    await question(t.fotos.insurance.nome);
    await sendPhoto();
    await question(t.conferir);
    expect(screen.getByText('ABC1D23')).toBeVisible();
    expect(mains().map(item => item.textContent)).toEqual([t.enviar]);
    expect(called('ride_submit_dossier')).toEqual([]);
    server(dossier({ status: 'submitted', files: files(...PHOTOS) }), due({ due_on: '2030-01-10' }));
    press(t.enviar);
    await question(t.analise);
    expect(called('ride_submit_dossier')).toEqual([{ p_dossier: 'ficha' }]);
    expect(screen.getByRole('heading', { level: 2, name: t.analise })).toHaveFocus();
    expect(screen.getByText(previsao.ate(dayInWords('2030-01-10')))).toBeVisible();
    expectAccessibleScreen();
  });

  // The questions leave the name of the last one in the history, and the photos and the check share that page
  it('corrigir os dados começa na primeira pergunta, e voltar da primeira foto, na última', async () => {
    server(dossier({ files: files(...PHOTOS) }));
    const check = open({ passo: 'uso' });
    await question(t.conferir);
    press(t.corrigirDados);
    await question(t.carro);
    check.unmount();
    server(dossier());
    open({ passo: 'uso' });
    await question(t.fotos[PHOTOS[0]].nome);
    press(kit.back);
    await question(t.uso);
  });

  it('a primeira que falta não depende da ordem do servidor', () => {
    expect(missingPhoto(dossier({ files: files('insurance', 'driver_photo') }))).toBe('driver_license');
    expect(missingPhoto(dossier({ files: files(...PHOTOS) }))).toBeUndefined();
  });
});

describe('a resposta da equipe', () => {
  it('passada a previsão, pede desculpa em vez de mostrar a data velha', async () => {
    server(dossier({ status: 'submitted' }), due({ due_on: '2030-01-10', late: true }));
    open();
    expect(await screen.findByText(previsao.passou)).toBeVisible();
  });

  it('devolvido mostra e pede só o que foi recusado', async () => {
    const back = dossier({ status: 'rejected', reason: 'Foto escura', files: files(...PHOTOS) });
    server(back, due({ refused: ['insurance'], can_reopen: true }), 'rejected');
    open();
    await question(t.devolvido);
    expect(screen.getByText(t.motivo('Foto escura'))).toBeVisible();
    expect(within(screen.getByRole('list')).getAllByRole('listitem').map(item => item.textContent)).toEqual([t.fotos.insurance.nome]);
    expectAccessibleScreen();
    server({ ...back, status: 'draft', files: files(...PHOTOS.slice(0, 6)) }, due());
    press(t.corrigir);
    await question(t.fotos.insurance.nome);
    expect(called('ride_reopen_dossier')).toEqual([{ p_dossier: 'ficha' }]);
    expect(screen.getByText(t.motivo('Foto escura'))).toBeVisible();
  });

  it('com o texto de privacidade novo, começa de novo com os dados já escritos', async () => {
    server(dossier({ status: 'rejected' }), due(), 'rejected');
    open();
    await question(t.devolvido);
    press(t.comecarDeNovo);
    await question(t.carro);
    press(kit.next);
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Nome Fictício');
    expect(called('ride_reopen_dossier')).toEqual([]);
  });

  it('aprovado leva à tela de dirigir; vencido pede documentos novos', async () => {
    server(dossier({ status: 'approved' }), due(), 'approved');
    const first = open();
    await question(t.aprovado);
    fireEvent.click(screen.getByRole('link', { name: t.dirigir }));
    expect(await screen.findByText('tela de dirigir')).toBeVisible();
    first.unmount();
    world.answers.ride_dashboard = panel({ simulation: false }, { valid_until: '2000-01-01' });
    open();
    await question(t.vencido);
    expect(mains().map(item => item.textContent)).toEqual([t.atualizarDocumentos]);
  });

  it('coleta fechada não pede nada', async () => {
    world.answers = { ride_dashboard: panel({ simulation: false }), ride_dossier: { open: false } };
    open();
    expect(await screen.findByText(t.fechado)).toBeVisible();
  });
});
