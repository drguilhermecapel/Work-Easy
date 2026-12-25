import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { documentos as t } from '../../copy/trabalho/documentos';
import { baseTables, functionData, occupationRow, ok, policyRow, providerRow, signInProvider, verificationPlanOf, type ProFake, type TableCall } from './fake';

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
const { AuthProvider } = await import('../../contexts/AuthContext');
const { proRoutes } = await import('../../pages/pro/routes');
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

const g = t.antecedentes;

describe('the background-check guide (plan QT-04)', () => {
  beforeEach(() => {
    provider = providerRow({ status: 'pending_review' });
    documents = [stored('documento_selfie')];
    const base = fake.tables.consents;
    fake.tables.consents = (call: TableCall) => {
      if (call.op !== 'insert') return typeof base === 'function' ? base(call) : ok([]);
      order.push('consent');
      return ok({ id: 'c-new', at: '2026-10-22T12:00:00Z', ...(call.payload as object) });
    };
  });

  /** The first question, answered by who has the certificate at hand. */
  const haveIt = async () => userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${g.jaTenho}`) }));

  it('is the one next step of an occupation whose policy asks for it, and records the consent before the file', async () => {
    verification = ['documento_selfie', 'cadastro_fiscal', 'antecedentes'];
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: t.nomes.antecedentes })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.enviadoTitulo })).toBeInTheDocument();

    // First only the question: the authorization and the file come with the sending
    expect(screen.getByRole('heading', { name: g.pergunta })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.arquivo })).not.toBeInTheDocument();
    await haveIt();
    expect(screen.getByRole('heading', { name: g.envioTitulo })).toHaveFocus();
    expect(screen.queryByRole('heading', { name: g.pergunta })).not.toBeInTheDocument();

    // Without the authorization nothing opens
    await userEvent.click(screen.getByRole('button', { name: t.arquivo }));
    expect(document.querySelector('input[type="file"][hidden]')).toBeNull();
    const box = screen.getByRole('checkbox', { name: g.autorizo });
    expect(box).toHaveFocus();
    expect(box).toHaveAccessibleDescription(g.marque);

    await userEvent.click(screen.getByRole('button', { name: g.lerTudo }));
    expect(await screen.findByRole('dialog', { name: g.textoTitulo })).toHaveTextContent('removida 30 dias depois');
    await userEvent.keyboard('{Escape}');

    await userEvent.click(box);
    await answer(t.arquivo, new File(['%PDF'], 'certidao.pdf', { type: 'application/pdf' }));
    expect(order).toEqual([]);
    await userEvent.click(await screen.findByRole('button', { name: t.usarArquivo }));
    await waitFor(() => expect(order).toEqual(['consent', 'upload:antecedentes']));
    expect(await screen.findByText(t.nadaAgora)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.nomes.antecedentes })).not.toBeInTheDocument();
  });

  it('teaches who does not have it, with the official site, and leads to the sending', async () => {
    verification = ['documento_selfie', 'antecedentes'];
    renderPro('/pro/cadastro');
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${g.aindaNao}`) }));
    expect(screen.getByRole('heading', { name: g.comoTitulo })).toHaveFocus();
    expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(expect.arrayContaining([...g.como]));
    const site = screen.getByRole('link', { name: new RegExp(g.site) });
    expect(site).toHaveAttribute('href', 'https://www.gov.br/pt-br/servicos/emitir-certidao-de-antecedentes-criminais');
    expect(site).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: g.baixei }));
    expect(screen.getByRole('heading', { name: g.envioTitulo })).toHaveFocus();
    expect(screen.getByRole('checkbox', { name: g.autorizo })).not.toBeChecked();
    // Opened the sending too early: the instructions are one tap away
    await userEvent.click(screen.getByRole('button', { name: g.naoTenho }));
    expect(screen.getByRole('heading', { name: g.comoTitulo })).toBeInTheDocument();
  });

  it("the phone's Back returns one part at a time, and after the sending it leaves the registration", async () => {
    verification = ['documento_selfie', 'antecedentes'];
    const PhoneBack = () => {
      const navigate = useNavigate();
      return <button type="button" onClick={() => navigate(-1)}>voltar do aparelho</button>;
    };
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/antes', '/pro/cadastro']} initialIndex={1}>
          <Suspense fallback={null}>
            <Routes>
              {proRoutes}
              <Route path="/antes" element={<p>tela de antes</p>} />
            </Routes>
          </Suspense>
          <PhoneBack />
        </MemoryRouter>
      </AuthProvider>,
    );
    const back = () => userEvent.click(screen.getByRole('button', { name: 'voltar do aparelho' }));
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${g.aindaNao}`) }));
    await userEvent.click(screen.getByRole('button', { name: g.baixei }));
    await back();
    expect(await screen.findByRole('heading', { name: g.comoTitulo })).toHaveFocus();
    await back();
    expect(await screen.findByRole('heading', { name: g.pergunta })).toHaveFocus();

    await haveIt();
    await userEvent.click(screen.getByRole('checkbox', { name: g.autorizo }));
    await answer(t.arquivo, photo());
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    expect(await screen.findByText(t.nadaAgora)).toBeInTheDocument();
    await back();
    expect(await screen.findByText('tela de antes')).toBeInTheDocument();
  });

  it('sends nothing when the consent could not be recorded', async () => {
    verification = ['documento_selfie', 'antecedentes'];
    fake.tables.consents = (call: TableCall) =>
      call.op === 'insert' ? { data: null, error: { message: 'offline' } } : baseTables({ provider: null }).consents(call);
    renderPro('/pro/cadastro');
    await haveIt();
    await userEvent.click(screen.getByRole('checkbox', { name: g.autorizo }));
    await answer(t.arquivo, photo());
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(uploads).toHaveLength(0);
  });

  it('does not appear in an occupation that does not ask for it', async () => {
    renderPro('/pro/cadastro');
    expect(await screen.findByText(t.nadaAgora)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.nomes.antecedentes })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: g.pergunta })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: new RegExp(g.site) })).not.toBeInTheDocument();
  });

  it('is not asked of a draft while the stages are on', async () => {
    provider = providerRow({ status: 'draft' });
    documents = [];
    verification = ['documento_selfie', 'antecedentes'];
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: t.partes.documento.titulo })).toBeInTheDocument();
    expect(screen.getByText(t.passo(1, 2))).toBeInTheDocument();
  });

  it('asks again after the consent was withdrawn, although the old file is still there', async () => {
    verification = ['documento_selfie', 'antecedentes'];
    documents = [stored('documento_selfie'), stored('antecedentes')];
    const base = fake.tables.consents;
    fake.tables.consents = (call: TableCall) =>
      call.op === 'insert' && typeof base === 'function'
        ? base(call)
        : ok([
            ...(baseTables({ provider: null }).consents(call).data as object[]),
            { id: 'c-w', user_id: 'prov-1', purpose: 'background_check', version: '2026-10', granted: false, at: '2026-11-01T12:00:00Z' },
          ]);
    renderPro('/pro/cadastro');
    expect(await screen.findByText(g.retirada)).toBeInTheDocument();
    await haveIt();
    expect(screen.getByText(t.privacidadeCertidao)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: g.autorizo }));
    await answer(t.arquivo, photo());
    await userEvent.click(await screen.findByRole('button', { name: t.usar }));
    expect(await screen.findByText(t.nadaAgora)).toBeInTheDocument();
    expect(order).toEqual(['consent', 'upload:antecedentes']);
  });
});
