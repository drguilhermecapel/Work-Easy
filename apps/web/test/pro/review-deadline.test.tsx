import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { documentos } from '../../copy/trabalho/documentos';
import { previsao as t } from '../../copy/trabalho/previsao';
import { baseTables, functionData, occupationRow, ok, policyRow, providerRow, ruleError, signInProvider, verificationPlanOf, type ProFake } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../lib/imageMetadata', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/imageMetadata')>()),
  stripImageMetadata: async (file: File) => file,
}));
let journey: 'off' | 'opt_in';
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: journey } }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

let provider: ReturnType<typeof providerRow> & { review_due_at?: string | null };
let documents: Array<Record<string, unknown>>;
const doc = (part: string, extra: object = {}) => ({
  id: `doc-${part}`, step: 'documento_selfie', part, storage_path: 'p', status: 'submitted', rejection_reason: null, expires_at: null,
  created_at: '2026-12-21T12:00:00Z', ...extra,
});

beforeEach(() => {
  // Monday 21/12/2026, 23:30 in São Paulo: already Tuesday in UTC
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T02:30:00Z') });
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ trabalho: 'opt_in' }));
  URL.createObjectURL = () => 'blob:previa';
  URL.revokeObjectURL = () => undefined;
  window.matchMedia = ((query: string) => ({ matches: query.includes('coarse'), addEventListener() {}, removeEventListener() {} })) as never;
  journey = 'opt_in';
  provider = { ...providerRow({ status: 'pending_review' }), review_due_at: '2026-12-24' };
  documents = [doc('documento'), doc('selfie')];
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: null }),
    providers: () => ok(provider),
    provider_occupations: () => ok([occupationRow('diarista')]),
    occupation_policies: () => ok([policyRow('diarista', { verification: ['documento_selfie'] })]),
    provider_neighborhoods: () => ok([{ neighborhood_id: 'nb-lapa' }]),
    provider_documents: () => ok(documents),
    bookings: () => ok([]),
    services: () => ok([]),
    availability: () => ok([]),
  };
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], documents, true));
});
afterEach(() => {
  vi.useRealTimers();
});

const forecast = 'Previsão de resposta: até quinta, 24/12.';

describe('expected answer date (plan QT-05)', () => {
  it('is written in words on the step-by-step screen, on the whole registration and on the panel', async () => {
    const steps = renderPro('/pro/cadastro');
    expect(await screen.findByText(forecast)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/em até \d+ (horas|dias)/);
    steps.unmount();
    const whole = renderPro('/pro/cadastro?ver=tudo');
    expect(await screen.findByText(forecast)).toBeInTheDocument();
    whole.unmount();
    journey = 'off';
    renderPro('/pro');
    expect(await screen.findByText(forecast)).toBeInTheDocument();
  });

  it('on the day itself is still the date; on the next day the screen says it is late', async () => {
    provider = { ...provider, review_due_at: '2026-12-21' };
    const sameDay = renderPro('/pro/cadastro');
    expect(await screen.findByText('Previsão de resposta: até segunda, 21/12.')).toBeInTheDocument();
    sameDay.unmount();
    provider = { ...provider, review_due_at: '2026-12-18' };
    renderPro('/pro/cadastro');
    expect(await screen.findByText(t.passou)).toBeInTheDocument();
  });

  it('appears right after the registration is sent', async () => {
    provider = { ...provider, status: 'draft', review_due_at: null };
    fake.rpcs.submit_provider_for_review = () => {
      provider = { ...provider, status: 'pending_review', review_due_at: '2026-12-24' };
      return ok('pending_review');
    };
    renderPro('/pro/cadastro');
    await userEvent.click(await screen.findByRole('button', { name: documentos.enviar }));
    expect(await screen.findByText(forecast)).toBeInTheDocument();
  });

  it('is absent while something waits for the person and comes back with the last correction', async () => {
    documents = [doc('documento', { status: 'rejected', rejection_reason: 'Foto cortada' }), doc('selfie')];
    provider = { ...provider, review_due_at: null };
    fake.functionsHandlers['provider-document-upload'] = () => {
      documents = [doc('documento', { id: 'doc-novo' }), doc('selfie')];
      provider = { ...provider, review_due_at: '2026-12-24' };
      return functionData(documents[0]);
    };
    renderPro('/pro/cadastro');
    expect(await screen.findByText(documentos.recusado('Foto cortada'))).toBeInTheDocument();
    expect(screen.queryByText(/Previsão de resposta/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: documentos.camera }));
    const input = document.querySelector<HTMLInputElement>('input[type="file"][hidden]')!;
    Object.defineProperty(input, 'files', { value: [new File(['foto'], 'foto.jpg', { type: 'image/jpeg' })], configurable: true });
    await act(async () => {
      fireEvent.change(input);
    });
    await userEvent.click(await screen.findByRole('button', { name: documentos.usar }));
    expect(await screen.findByText(forecast)).toBeInTheDocument();
  });

  it('a database that cannot answer costs only the line, and an approved registration never asks', async () => {
    const reads: string[] = [];
    fake.tables.providers = call => {
      reads.push(String(call.columns));
      return call.columns === 'review_due_at' ? ruleError('column does not exist', '42703') : ok(provider);
    };
    const pending = renderPro('/pro/cadastro');
    expect(await screen.findByText(documentos.enviadoTexto)).toBeInTheDocument();
    await waitFor(() => expect(reads).toContain('review_due_at'));
    await act(async () => {}); // the refused answer reaches the screen
    expect(screen.queryByText(/Previsão de resposta/)).not.toBeInTheDocument();
    pending.unmount();
    reads.length = 0;
    provider = { ...provider, status: 'approved' };
    renderPro('/pro/cadastro?ver=tudo');
    await screen.findByText('Situação do cadastro:');
    expect(reads).not.toContain('review_due_at');
  });
});
