import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { documentos as t } from '../../copy/trabalho/documentos';
import { NEIGHBORHOODS, baseTables, functionData, functionError, occupationRow, ok, policyRow, providerRow, ruleError, signInProvider, verificationPlanOf, type ProFake } from './fake';
import { cadastroRapido } from '../../copy/trabalho/cadastro';
import { DOCUMENT_MAX_BYTES } from '../../services/providers';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../lib/imageMetadata', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/imageMetadata')>()),
  stripImageMetadata: async (file: File) => file,
}));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: 'opt_in' } }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

let provider: ReturnType<typeof providerRow> | null;
let documents: Array<Record<string, unknown>>;
let verification: string[];
let progressive: boolean;
let uploads: FormData[];
/** What reached the server, in order. */
let order: string[];

const photo = (name = 'foto.jpg', type = 'image/jpeg') => new File(['foto'], name, { type });
const stored = (step: string, extra: object = {}) => ({
  id: `doc-${step}`, step, part: null, storage_path: 'p', status: 'submitted', rejection_reason: null, expires_at: null, created_at: '2026-10-22T12:00:00Z', ...extra,
});

/** Opens the chooser with the button and answers it with the file, as the person would. */
const answer = async (button: string, file: File) => {
  await userEvent.click(await screen.findByRole('button', { name: button }));
  const input = document.querySelector<HTMLInputElement>('input[type="file"][hidden]')!;
  expect(input).not.toBeNull();
  const opened = { accept: input.accept, capture: input.getAttribute('capture') };
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    fireEvent.change(input);
  });
  return opened;
};
const touch = (coarse: boolean) => {
  window.matchMedia = ((query: string) => ({ matches: coarse && query.includes('coarse'), addEventListener() {}, removeEventListener() {} })) as never;
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ trabalho: 'opt_in' }));
  URL.createObjectURL = () => 'blob:previa';
  URL.revokeObjectURL = () => undefined;
  touch(true);
  provider = providerRow({ status: 'draft' });
  documents = [];
  verification = ['documento_selfie', 'cadastro_fiscal'];
  progressive = true;
  uploads = [];
  order = [];
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: null }),
    providers: () => ok(provider),
    provider_occupations: () => ok([occupationRow('diarista')]),
    occupation_policies: () => ok([policyRow('diarista', { verification })]),
    provider_neighborhoods: () => ok([{ neighborhood_id: 'nb-lapa' }]),
    provider_documents: () => ok(documents),
  };
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(verification, documents, progressive));
  fake.rpcs.submit_provider_for_review = () => {
    order.push('submit');
    provider = { ...provider!, status: 'pending_review' };
    return ok('pending_review');
  };
  fake.functionsHandlers['provider-document-upload'] = body => {
    const form = body as FormData;
    uploads.push(form);
    order.push(`upload:${form.get('step')}`);
    const row = stored(String(form.get('step')), { id: `doc-${uploads.length}`, part: form.get('part') });
    documents = [row, ...documents.filter(doc => !(doc.step === row.step && doc.part === row.part))];
    return functionData(row);
  };
});

describe('the document and the selfie with the camera (plan QT-04)', () => {
  it('four answers and two photos send the registration by themselves', async () => {
    provider = null;
    fake.tables.neighborhoods = () => ok(NEIGHBORHOODS);
    fake.rpcs.my_worker_waitlist = () => ok(null);
    fake.rpcs.start_provider = () => {
      provider = providerRow({ status: 'draft' });
      return ok({ provider_id: 'prov-1', slug: 'joana', created: true });
    };
    renderPro('/pro/cadastro?ocupacao=diarista');
    const name = await screen.findByLabelText(cadastroRapido.nome);
    await userEvent.clear(name);
    await userEvent.type(name, 'Joana Lima');
    await userEvent.type(screen.getByLabelText(cadastroRapido.onde), 'Lapa');
    await userEvent.click(await screen.findByRole('radio', { name: 'Lapa' }));
    await userEvent.clear(screen.getByLabelText(cadastroRapido.celular));
    await userEvent.type(screen.getByLabelText(cadastroRapido.celular), '11 91234-5678');
    await userEvent.click(screen.getByRole('button', { name: cadastroRapido.criar }));

    expect(await screen.findByRole('heading', { name: t.partes.documento.titulo })).toHaveFocus();
    expect(screen.getByText(t.criado)).toBeInTheDocument();
    expect(screen.getByText(t.passo(1, 2))).toBeInTheDocument();
    expect(screen.getByText(t.privacidade)).toBeInTheDocument();
    expect(await answer(t.camera, photo())).toMatchObject({ capture: 'environment' });
    // Nothing leaves the device before the person says the photo is good
    expect(await screen.findByRole('img', { name: t.previa })).toBeInTheDocument();
    expect(screen.getByText(t.ficouBoa)).toHaveFocus();
    expect(uploads).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: t.usar }));

    expect(await screen.findByRole('heading', { name: t.partes.selfie.titulo })).toHaveFocus();
    expect(screen.getByText(t.passo(2, 2))).toBeInTheDocument();
    expect(await answer(t.camera, photo('selfie.jpg'))).toMatchObject({ capture: 'user' });
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));

    expect(await screen.findByRole('heading', { name: t.enviadoTitulo })).toHaveFocus();
    expect(provider).toMatchObject({ status: 'pending_review' });
    expect(uploads.map(form => [form.get('step'), form.get('part')])).toEqual([['documento_selfie', 'documento'], ['documento_selfie', 'selfie']]);
    expect(order).toEqual(['upload:documento_selfie', 'upload:documento_selfie', 'submit']);
    expect(screen.getByText(t.nadaAgora)).toBeInTheDocument();
  });

  it('takes another photo before sending', async () => {
    renderPro('/pro/cadastro');
    await answer(t.camera, photo('ruim.jpg'));
    await answer(t.tirarOutra, photo('boa.jpg'));
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect((uploads[0].get('file') as File).name).toBe('boa.jpg');
  });

  it('without a camera it opens the list of files, and a wrong file is told next to the step', async () => {
    touch(false);
    renderPro('/pro/cadastro');
    const button = await screen.findByRole('button', { name: t.arquivo });
    expect(screen.queryByRole('button', { name: t.camera })).not.toBeInTheDocument();

    expect((await answer(t.arquivo, new File(['x'], 'a.txt', { type: 'text/plain' }))).capture).toBeNull();
    expect(await screen.findByRole('alert')).toHaveTextContent(t.tipoErrado);
    expect(button).toHaveAccessibleDescription(t.tipoErrado);

    const big = photo('grande.jpg');
    Object.defineProperty(big, 'size', { value: DOCUMENT_MAX_BYTES + 1 });
    await answer(t.arquivo, big);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.grande);
    expect(uploads).toHaveLength(0);

    await answer(t.arquivo, new File(['%PDF'], 'cnh.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText(t.semPrevia('cnh.pdf'))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a selfie is only a photo', async () => {
    documents = [stored('documento_selfie', { part: 'documento' })];
    renderPro('/pro/cadastro');
    await screen.findByRole('heading', { name: t.partes.selfie.titulo });
    const { accept } = await answer(t.arquivo, new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }));
    expect(accept).not.toContain('pdf');
    expect(await screen.findByRole('alert')).toHaveTextContent(t.tipoErradoFoto);
  });

  it('keeps the photo when the upload fails, to send it again', async () => {
    const works = fake.functionsHandlers['provider-document-upload'];
    fake.functionsHandlers['provider-document-upload'] = () => functionError(503, 'server_error', 'Fora do ar');
    renderPro('/pro/cadastro');
    await answer(t.camera, photo());
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fake.functionsHandlers['provider-document-upload'] = works;
    await userEvent.click(screen.getByRole('button', { name: t.usar }));
    expect(await screen.findByRole('heading', { name: t.partes.selfie.titulo })).toBeInTheDocument();
  });

  it('does not ask for the same photo twice when the plan cannot be read after it', async () => {
    const works = fake.rpcs.provider_verification_plan;
    renderPro('/pro/cadastro');
    await answer(t.camera, photo());
    fake.rpcs.provider_verification_plan = () => ({ data: null, error: { message: 'offline' } });
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    expect(await screen.findByRole('heading', { name: t.chegou })).toHaveFocus();
    expect(screen.queryByRole('heading', { name: t.partes.documento.titulo })).not.toBeInTheDocument();
    fake.rpcs.provider_verification_plan = works;
    await userEvent.click(screen.getByRole('button', { name: t.continuar }));
    expect(await screen.findByRole('heading', { name: t.partes.selfie.titulo })).toBeInTheDocument();
  });

  it('a registration with everything in, not sent, has one button', async () => {
    documents = [stored('documento_selfie')];
    renderPro('/pro/cadastro');
    await userEvent.click(await screen.findByRole('button', { name: t.enviar }));
    expect(await screen.findByRole('heading', { name: t.enviadoTitulo })).toBeInTheDocument();
  });

  it('with the stages switched off it goes through every document before sending', async () => {
    progressive = false;
    documents = [stored('documento_selfie')];
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: /CPF ou CNPJ/ })).toBeInTheDocument();
    expect(screen.getByText(t.passo(3, 3))).toBeInTheDocument();
    await answer(t.arquivo, photo('cpf.jpg'));
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    expect(await screen.findByRole('heading', { name: t.enviadoTitulo })).toBeInTheDocument();
    expect(order).toEqual(['upload:cadastro_fiscal', 'submit']);
  });

  it('a refused selfie comes back with its reason', async () => {
    provider = providerRow({ status: 'pending_review' });
    documents = [stored('documento_selfie', { id: 'a', part: 'documento' }), stored('documento_selfie', { id: 'b', part: 'selfie', status: 'rejected', rejection_reason: 'Rosto coberto' })];
    renderPro('/pro/cadastro');
    expect(await screen.findByText(t.recusado('Rosto coberto'))).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.partes.selfie.titulo })).toBeInTheDocument();
  });

  it('keeps the whole registration one tap away, and shows it to an approved provider', async () => {
    const view = renderPro('/pro/cadastro');
    expect(await screen.findByRole('link', { name: t.verTudo })).toHaveAttribute('href', '/pro/cadastro?ver=tudo');
    view.unmount();
    const all = renderPro('/pro/cadastro?ver=tudo');
    expect(await screen.findByText('2. Bairros atendidos')).toBeInTheDocument();
    all.unmount();
    provider = providerRow({ status: 'approved' });
    documents = [stored('documento_selfie', { status: 'accepted' })];
    renderPro('/pro/cadastro');
    expect(await screen.findByText('2. Bairros atendidos')).toBeInTheDocument();
  });

  it('moves on when the registration had already been sent and the answer was lost', async () => {
    documents = [stored('documento_selfie')];
    fake.rpcs.submit_provider_for_review = () => ruleError('invalid_transition');
    renderPro('/pro/cadastro');
    await userEvent.click(await screen.findByRole('button', { name: t.enviar }));
    expect(await screen.findByRole('heading', { name: t.enviadoTitulo })).toHaveFocus();
  });

  it('does not go back to the sign-up form when the account cannot be read after sending', async () => {
    documents = [stored('documento_selfie')];
    renderPro('/pro/cadastro');
    const button = await screen.findByRole('button', { name: t.enviar });
    fake.tables.providers = () => ({ data: null, error: { message: 'offline' } });
    await userEvent.click(button);
    expect(await screen.findByRole('heading', { name: t.enviadoTitulo })).toBeInTheDocument();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(screen.getByRole('heading', { name: t.enviadoTitulo })).toBeInTheDocument();
    expect(screen.queryByLabelText(cadastroRapido.nome)).not.toBeInTheDocument();
  });

  it('does not send by itself a registration without a neighborhood', async () => {
    documents = [stored('documento_selfie', { part: 'documento' })];
    fake.tables.provider_neighborhoods = () => ok([]);
    renderPro('/pro/cadastro');
    await answer(t.camera, photo());
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    expect(await screen.findByRole('button', { name: t.enviar })).toBeEnabled();
    expect(screen.getByText(t.semBairro)).toBeInTheDocument();
    expect(order).not.toContain('submit');
  });

  it('a refused registry is a pendency, not "nothing to do"', async () => {
    provider = providerRow({ status: 'pending_review' });
    documents = [stored('documento_selfie')];
    fake.tables.provider_occupations = () => ok([{ ...occupationRow('diarista'), registry_status: 'rejected' }]);
    renderPro('/pro/cadastro');
    expect(await screen.findByText(t.registroRecusado)).toBeInTheDocument();
    expect(screen.queryByText(t.nadaAgora)).not.toBeInTheDocument();
  });

  it('keeps the other ways out when the plan cannot be read', async () => {
    fake.rpcs.provider_verification_plan = () => ({ data: null, error: { message: 'offline' } });
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.verTudo })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.pessoa })).toBeInTheDocument();
  });
});
