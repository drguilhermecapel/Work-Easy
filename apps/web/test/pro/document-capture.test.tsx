import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { documentos as t } from '../../copy/trabalho/documentos';
import { meuCadastro } from '../../copy/trabalho/meuCadastro';
import { baseTables, functionData, functionError, occupationRow, ok, policyRow, providerRow, ruleError, signInProvider, verificationPlanOf, type ProFake } from './fake';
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
// The questions have their own tests (cadastro-rapido.test.tsx). Here only what follows them matters
const QUESTIONS = 'responder as perguntas';
vi.mock('../../pages/pro/CadastroRapido', async () => {
  const { useAuth } = await import('../../contexts/AuthContext');
  const Questions = ({ onCreated }: { onCreated?: () => void }) => {
    const { refreshProfile } = useAuth();
    const answer = () => {
      provider = providerRow({ status: 'draft' });
      onCreated?.();
      refreshProfile?.();
    };
    return <button type="button" onClick={answer}>{QUESTIONS}</button>;
  };
  return { default: Questions };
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
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ trabalho: 'opt_in' }));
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
  it('after the questions, two photos send the registration by themselves', async () => {
    provider = null;
    renderPro('/pro/cadastro');
    await userEvent.click(await screen.findByRole('button', { name: QUESTIONS }));

    expect(await screen.findByRole('heading', { name: t.partes.documento.titulo })).toHaveFocus();
    expect(screen.getByText(t.criado)).toBeInTheDocument();
    expect(screen.getByText(t.passo(1, 2))).toBeInTheDocument();
    expect(screen.getByText(t.privacidade)).toBeInTheDocument();
    // Nothing was sent yet: there is nothing to look at
    expect(screen.queryByRole('link', { name: t.verEnviados })).not.toBeInTheDocument();
    expect(await answer(t.camera, photo())).toMatchObject({ capture: 'environment' });
    // Nothing leaves the device before the person says the photo is good
    expect(await screen.findByRole('img', { name: t.previa })).toBeInTheDocument();
    expect(screen.getByText(t.ficouBoa)).toHaveFocus();
    expect(uploads).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: t.usar }));

    expect(await screen.findByRole('heading', { name: t.partes.selfie.titulo })).toHaveFocus();
    expect(screen.getByText(t.passo(2, 2))).toBeInTheDocument();
    expect(screen.queryByText(t.criado)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.verEnviados })).toHaveAttribute('href', '/pro/cadastro?parte=documentos');
    expect(await answer(t.camera, photo('selfie.jpg'))).toMatchObject({ capture: 'user' });
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));

    expect(await screen.findByRole('heading', { name: t.enviadoTitulo })).toHaveFocus();
    expect(provider).toMatchObject({ status: 'pending_review' });
    expect(uploads.map(form => [form.get('step'), form.get('part')])).toEqual([['documento_selfie', 'documento'], ['documento_selfie', 'selfie']]);
    expect(order).toEqual(['upload:documento_selfie', 'upload:documento_selfie', 'submit']);
    expect(screen.getByText(t.nadaAgora)).toBeInTheDocument();
  });

  it('brings the photo, the question and both answers into view together', async () => {
    const shown: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { shown.push(this); };
    onTestFinished(() => void Reflect.deleteProperty(Element.prototype, 'scrollIntoView'));
    renderPro('/pro/cadastro');
    await answer(t.camera, photo());
    expect(await screen.findByText(t.ficouBoa)).toHaveFocus();
    expect(shown).toHaveLength(1);
    expect(shown[0]).toContainElement(screen.getByRole('img', { name: t.previa }));
    for (const name of [t.usar, t.tirarOutra]) expect(shown[0]).toContainElement(screen.getByRole('button', { name }));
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

    const big = new File(['%PDF'], 'grande.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: DOCUMENT_MAX_BYTES + 1 });
    await answer(t.arquivo, big);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.grande);
    expect(uploads).toHaveLength(0);

    await answer(t.arquivo, new File(['%PDF'], 'cnh.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText(t.semPrevia('cnh.pdf'))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a photo over the limit is not refused here: the sending makes it smaller', async () => {
    const big = photo('grande.jpg');
    Object.defineProperty(big, 'size', { value: DOCUMENT_MAX_BYTES + 1 });
    renderPro('/pro/cadastro');
    await answer(t.camera, big);
    expect(await screen.findByText(t.ficouBoa)).toBeInTheDocument();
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
    // What went wrong takes the place of the question: on a small screen both would push the button out
    expect(screen.queryByText(t.ficouBoa)).not.toBeInTheDocument();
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
    expect(await screen.findByRole('heading', { name: t.nomes.cadastro_fiscal })).toBeInTheDocument();
    expect(screen.getByText(t.dicas.cadastro_fiscal!)).toBeInTheDocument();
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
    // The next step is hers, so nothing here tells her to wait for the team
    expect(screen.getByText(t.faltaAbaixo)).toBeInTheDocument();
    expect(screen.queryByText(t.enviadoTexto)).not.toBeInTheDocument();
  });

  it('says the name of the course when the policy asks for one we know, and only then', async () => {
    documents = [stored('documento_selfie')];
    const plan = (occupations: string[]) => ({
      progressive: false,
      steps: [{ step: 'certificado_curso', stage: 'entrada', state: 'missing', rejection_reason: null, occupations, parts: [] }],
    });
    fake.rpcs.provider_verification_plan = () => ok(plan(['eletricista-residencial-e-comercial']));
    const view = renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: t.nomes.certificado_curso })).toBeInTheDocument();
    expect(screen.getByText(/NR-10/)).toBeInTheDocument();
    view.unmount();
    // Two occupations may ask for two courses: naming one of them would be wrong
    fake.rpcs.provider_verification_plan = () => ok(plan(['eletricista-residencial-e-comercial', 'bombeiro-civil']));
    renderPro('/pro/cadastro');
    expect(await screen.findByText(t.dicas.certificado_curso!)).toBeInTheDocument();
    expect(screen.queryByText(/NR-10/)).not.toBeInTheDocument();
  });

  it('shows one step at a time, and the whole registration stays at its own address', async () => {
    const view = renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: t.partes.documento.titulo })).toBeInTheDocument();
    expect(screen.queryByText('2. Bairros atendidos')).not.toBeInTheDocument();
    expect(view.container.querySelector('a[href*="ver=tudo"]')).toBeNull();
    view.unmount();
    renderPro('/pro/cadastro?ver=tudo');
    expect(await screen.findByText('2. Bairros atendidos')).toBeInTheDocument();
    expect(screen.getByText('4. Enviar para análise')).toBeInTheDocument();
  });

  it('who was approved finds a short list, not the whole registration', async () => {
    provider = providerRow({ status: 'approved' });
    documents = [stored('documento_selfie', { status: 'accepted' })];
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: t.aprovadoTitulo })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: new RegExp(meuCadastro.partes.bairros) })).toHaveAttribute('href', '/pro/cadastro?parte=bairros');
    expect(screen.queryByText('2. Bairros atendidos')).not.toBeInTheDocument();
    expect(screen.queryByText('4. Enviar para análise')).not.toBeInTheDocument();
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
    expect(screen.queryByRole('button', { name: QUESTIONS })).not.toBeInTheDocument();
  });

  it('does not send by itself a registration without a neighborhood', async () => {
    documents = [stored('documento_selfie', { part: 'documento' })];
    fake.tables.provider_neighborhoods = () => ok([]);
    renderPro('/pro/cadastro');
    // One thing at a time: while a file is missing, only the file
    expect(await screen.findByRole('heading', { name: t.partes.selfie.titulo })).toBeInTheDocument();
    expect(screen.queryByText(t.semBairro)).not.toBeInTheDocument();
    await answer(t.camera, photo());
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    expect(await screen.findByText(t.semBairro)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.escolherBairros })).toHaveAttribute('href', '/pro/cadastro?parte=bairros');
    expect(order).not.toContain('submit');
    // The person may still send it as it is
    await userEvent.click(screen.getByRole('button', { name: t.enviar }));
    expect(await screen.findByRole('heading', { name: t.enviadoTitulo })).toBeInTheDocument();
  });

  it('does not send by itself a registration with a refused registry', async () => {
    documents = [stored('documento_selfie', { part: 'documento' })];
    fake.tables.provider_occupations = () => ok([{ ...occupationRow('diarista'), registry_status: 'rejected' }]);
    renderPro('/pro/cadastro');
    await answer(t.camera, photo());
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    expect(await screen.findByText(t.registroRecusado)).toBeInTheDocument();
    expect(order).not.toContain('submit');
  });

  it('a refused registry is a pendency, not "nothing to do"', async () => {
    provider = providerRow({ status: 'pending_review' });
    documents = [stored('documento_selfie')];
    fake.tables.provider_occupations = () => ok([{ ...occupationRow('diarista'), registry_status: 'rejected' }]);
    renderPro('/pro/cadastro');
    expect(await screen.findByText(t.registroRecusado)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.corrigirRegistro })).toHaveAttribute('href', '/pro/cadastro?parte=registro');
    expect(screen.queryByText(t.nadaAgora)).not.toBeInTheDocument();
  });

  it('a refused file comes first: what is also pending stays below, and there is one main button', async () => {
    provider = providerRow({ status: 'pending_review' });
    documents = [stored('documento_selfie', { id: 'a', part: 'documento' }), stored('documento_selfie', { id: 'b', part: 'selfie', status: 'rejected', rejection_reason: 'Rosto coberto' })];
    fake.tables.provider_occupations = () => ok([{ ...occupationRow('diarista'), registry_status: 'rejected' }]);
    fake.tables.provider_neighborhoods = () => ok([]);
    const mainButtons = () => [...document.querySelectorAll('.bg-primary.min-h-12')].map(button => button.textContent!.trim());
    const view = renderPro('/pro/cadastro');
    expect(await screen.findByRole('link', { name: t.corrigirRegistro })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.escolherBairros })).toBeInTheDocument();
    expect(mainButtons()).toEqual([t.camera]);
    view.unmount();

    documents = [stored('documento_selfie')];
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('link', { name: t.escolherBairros })).toBeInTheDocument();
    expect(mainButtons()).toEqual([t.corrigirRegistro]);
  });

  it('keeps the other ways out when the plan cannot be read', async () => {
    const works = fake.rpcs.provider_verification_plan;
    fake.rpcs.provider_verification_plan = () => ({ data: null, error: { message: 'offline' } });
    const view = renderPro('/pro/cadastro');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.pessoa })).toBeInTheDocument();
    view.unmount();

    // Who already sent it still reaches what may be changed, and trying again brings the screen
    provider = providerRow({ status: 'approved' });
    documents = [stored('documento_selfie', { status: 'accepted' })];
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: new RegExp(meuCadastro.partes.nome) })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.pessoa })).toBeInTheDocument();
    fake.rpcs.provider_verification_plan = works;
    await userEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }));
    expect(await screen.findByRole('heading', { name: t.aprovadoTitulo })).toBeInTheDocument();
  });
});
