import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { analise as t } from '../../copy/admin/analise';
import { ADMIN_ID, DOC_ID, DOC2_ID, PROVIDER_ID, type AdminWorld } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createAdminFake, current } = await import('./fake');
  return { supabase: createAdminFake(() => current.world), backendEnabled: true };
});

const { callsOf, downloads, fake, renderAdmin, resetWorld, rpcNames, seePicture } = await import('./harness');

// Plan QT-06: the review queue by expected date and the review of a registration on one screen.

const user = userEvent.setup();
let world: AdminWorld;
beforeEach(() => {
  world = resetWorld();
  downloads.mockClear();
});

describe('review queue', () => {
  const add = (name: string, extra: Record<string, unknown>) =>
    world.tables.admin_provider_queue_v2.push({
      ...world.tables.admin_provider_queue_v2[0], provider_id: `b0000000-0000-4000-8000-0000000000${20 + world.tables.admin_provider_queue_v2.length}`, display_name: name, full_name: name, ...extra,
    });

  it('shows whose turn it is, the date and what the person still has to send, in the order of the database', async () => {
    Object.assign(world.tables.admin_provider_queue_v2[0], { priority: 3 });
    add('Bia Espera', { priority: 4, situation: 'waiting', review_due_at: null, missing_steps: { diarista: ['antecedentes'], passadeira: ['antecedentes'] } });
    add('Caio Atrasado', { priority: 1, situation: 'late', review_due_at: '2026-12-18' });
    add('Duda Hoje', { priority: 2, situation: 'today', review_due_at: '2026-12-21' });
    renderAdmin('/admin/prestadores');
    const late = await screen.findByRole('link', { name: /Caio Atrasado/ });
    expect(within(late).getByText(t.situacao.late)).toBeInTheDocument();
    expect(within(late).getByText('A previsão era 18/12/2026')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /Duda Hoje/ })).getByText(t.situacao.today)).toBeInTheDocument();
    const waiting = screen.getByRole('link', { name: /Bia Espera/ });
    expect(within(waiting).getByText(t.situacao.waiting)).toBeInTheDocument();
    expect(within(waiting).getByText('Falta: Certidão de antecedentes criminais')).toBeInTheDocument();
    const mine = screen.getByRole('link', { name: /Dr\. Paulo Cardio/ });
    expect(within(mine).getByText('Responder até 24/12/2099')).toBeInTheDocument();
    expect(within(mine).queryByText(t.retirada)).not.toBeInTheDocument();
    expect(within(mine).queryByText(/^Falta:/)).not.toBeInTheDocument();
    const order = screen.getAllByRole('link').map(link => /Caio|Duda|Paulo|Bia/.exec(link.textContent ?? '')?.[0]).filter(Boolean);
    expect(order).toEqual(['Caio', 'Duda', 'Paulo', 'Bia']);
  });

  it('counts in the menu what waits for the team and what is late', async () => {
    world.tables.admin_review_counts = [{ to_review: 5, late: 1, waiting: 2, documents: 7 }];
    renderAdmin('/admin/prestadores');
    expect(await screen.findByRole('link', { name: 'Prestadores: 5 para analisar, 1 atrasado' })).toHaveAttribute('href', '/admin/prestadores');
  });

  it('shows no counter at zero or when it cannot be read', async () => {
    world.tables.admin_review_counts = [{ to_review: 0, late: 0, waiting: 3, documents: 0 }];
    const first = renderAdmin('/admin/prestadores');
    await waitFor(() => expect(callsOf('admin_review_counts').length).toBeGreaterThan(0));
    expect(await screen.findByRole('link', { name: 'Prestadores' })).toBeInTheDocument();
    first.unmount();
    fake.rpcs.admin_review_counts = () => ({ data: null, error: { message: 'offline' } });
    renderAdmin('/admin/prestadores');
    expect(await screen.findByRole('link', { name: 'Prestadores' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the late ones in the panel', async () => {
    add('Caio Atrasado', { priority: 1, situation: 'late', review_due_at: '2026-12-18' });
    renderAdmin('/admin/painel');
    const card = (await screen.findByText(t.painelAtrasados)).closest('a') as HTMLElement;
    expect(await within(card).findByText('1')).toBeInTheDocument();
  });
});

describe('review on one screen', () => {
  const plan = () => {
    const docs = world.tables.provider_documents;
    const state = (part: string) => String(docs.find(doc => doc.part === part)?.status ?? 'missing');
    const both = [state('documento'), state('selfie')];
    const face = both.includes('rejected') ? 'rejected' : both.every(item => item === 'accepted') ? 'accepted' : 'submitted';
    const criminal = String(docs.find(doc => doc.step === 'antecedentes')?.status ?? 'missing');
    const step = (name: string, stage: string, value: string) => ({ step: name, stage, state: value, rejection_reason: null, occupations: ['diarista'], parts: [] });
    return { progressive: true, steps: [step('documento_selfie', 'entrada', face), step('antecedentes', 'aprovacao', criminal)] };
  };

  beforeEach(() => {
    const [photo] = world.tables.provider_documents;
    world.tables.provider_documents = [
      { ...photo, id: DOC2_ID, part: 'selfie', storage_path: `${PROVIDER_ID}/selfie.jpg` },
      { ...photo, id: DOC_ID, part: 'documento', storage_path: `${PROVIDER_ID}/rg.jpg` },
    ];
    Object.assign(world.tables.provider_occupations[0], { occupation_slug: 'diarista', registry_number: null, registry_uf: null, registry_status: 'not_required' });
    world.tables.occupation_policies = [
      { occupation_slug: 'diarista', regulated: false, regulator_body: '', registry_name: '', legal_basis: '', verification: ['documento_selfie', 'antecedentes'], sources: [] },
    ];
    fake.rpcs.provider_verification_plan = () => ({ data: plan(), error: null });
  });
  const button = (name: string) => screen.findByRole('button', { name });

  it('takes 4 taps with the document and the selfie: open, accept, accept, approve', async () => {
    renderAdmin('/admin/prestadores');
    await user.click(await screen.findByRole('link', { name: /Dr\. Paulo Cardio/ }));
    await seePicture('Documento com foto');
    await seePicture('Selfie');
    await user.click(await button('Aceitar: Documento com foto'));
    expect(await screen.findByText('Documento com foto: aceito.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.titulo })).toHaveFocus();
    // The document stays in sight, to be compared with the selfie
    expect(screen.getByRole('img', { name: 'Documento com foto' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.aprovar })).not.toBeInTheDocument();
    await user.click(await button('Aceitar: Selfie'));
    await user.click(await button(t.aprovar));
    expect(await screen.findByText(t.aprovado)).toBeInTheDocument();
    expect(callsOf('admin_set_provider_status')[0].args).toEqual({ p_provider: PROVIDER_ID, p_status: 'approved', p_reason: t.aprovarMotivo });
    // Each file was recorded once, and nothing was opened again after the decisions
    expect(callsOf('admin_log_document_view')).toHaveLength(2);
    expect(downloads).toHaveBeenCalledTimes(2);
    expect(world.userId).toBe(ADMIN_ID);
  });

  it('downloads nothing when the opening cannot be recorded', async () => {
    fake.rpcs.admin_log_document_view = () => ({ data: null, error: { message: 'offline' } });
    renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
    expect(await button('Ver arquivo: Selfie')).toBeInTheDocument();
    expect(fake.signedUrlCalls).toHaveLength(0);
    expect(downloads).not.toHaveBeenCalled();
    expect(await button('Aceitar: Selfie')).toBeDisabled();
  });

  it('offers a new tab when the picture does not show, and accepts after it was opened', async () => {
    downloads.mockResolvedValue({ ok: false, blob: async () => new Blob() });
    renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
    const link = await screen.findByRole('link', { name: 'Abrir em nova aba : Selfie' });
    expect(screen.getAllByText(t.semPrevia)).toHaveLength(2);
    expect(await button('Aceitar: Selfie')).toBeDisabled();
    link.addEventListener('click', event => event.preventDefault());
    await user.click(link);
    expect(await button('Aceitar: Selfie')).toBeEnabled();
    downloads.mockResolvedValue({ ok: true, blob: async () => new Blob() });
  });

  it('returns a document with a ready reason, written for the person', async () => {
    renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
    await user.click(await button('Devolver: Selfie'));
    await user.click(screen.getByRole('radio', { name: 'Selfie não corresponde' }));
    await user.click(await button(t.confirmarDevolucao));
    expect(await screen.findByText('Selfie: devolvido para a pessoa.')).toBeInTheDocument();
    expect(callsOf('admin_review_document')[0].args).toEqual({
      p_document: DOC2_ID, p_accept: false, p_reason: 'Não deu para reconhecer você na selfie. Tire outra, de frente, com luz e sem óculos escuros.',
    });
    expect(screen.queryByRole('button', { name: t.aprovar })).not.toBeInTheDocument();
  });

  it('shows the accepted document next to a selfie sent again', async () => {
    world.tables.provider_documents[1].status = 'accepted';
    renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
    expect(await screen.findByRole('img', { name: 'Documento com foto' })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'Selfie' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceitar: Documento com foto' })).not.toBeInTheDocument();
  });

  it('opens no picture when there is nothing to check', async () => {
    for (const doc of world.tables.provider_documents) doc.status = 'accepted';
    renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
    expect(await button(t.aprovar)).toBeInTheDocument();
    expect(rpcNames()).not.toContain('admin_log_document_view');
  });

  it('releases the occupation in one tap when its last document is accepted, never by itself', async () => {
    for (const doc of world.tables.provider_documents) doc.status = 'accepted';
    world.tables.providers[0].status = 'approved';
    world.tables.provider_documents.push({ ...world.tables.provider_documents[0], id: 'e0000000-0000-4000-8000-000000000009', step: 'antecedentes', part: null, status: 'submitted', storage_path: `${PROVIDER_ID}/certidao.pdf` });
    // The policy of the fake database only knows accepted documents by step
    renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
    // A certificate is not opened by itself
    await user.click(await button('Ver arquivo: Certidão de antecedentes criminais'));
    const link = await screen.findByRole('link', { name: /Abrir em nova aba/ });
    link.addEventListener('click', event => event.preventDefault());
    await user.click(link);
    expect(downloads).not.toHaveBeenCalled();
    await user.click(await button('Aceitar: Certidão de antecedentes criminais'));
    const release = await button('Liberar Diarista');
    expect(callsOf('admin_set_occupation_approval')).toHaveLength(0);
    await user.click(release);
    expect(await screen.findByText('Diarista: liberada para receber pedidos.')).toBeInTheDocument();
    expect(callsOf('admin_set_occupation_approval')[0].args).toEqual({ p_provider: PROVIDER_ID, p_occupation: 'diarista', p_approved: true, p_reason: t.liberarMotivo });
  });

  it('does not offer in one tap an occupation the team took back, and shows why', async () => {
    for (const doc of world.tables.provider_documents) doc.status = 'accepted';
    world.tables.providers[0].status = 'approved';
    world.tables.provider_documents.push({ ...world.tables.provider_documents[0], id: 'e0000000-0000-4000-8000-000000000009', step: 'antecedentes', part: null });
    const decision = (at: string, approved: boolean, reason: string) => ({ action: 'occupation.approval', entity: 'provider_occupation', entity_id: `${PROVIDER_ID}:diarista`, data: { approved, reason }, at });
    world.tables.audit_log = [decision('2026-12-01T10:00:00Z', true, 'Conferido.'), decision('2026-12-10T10:00:00Z', false, 'Reclamação grave.')];
    renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
    expect(await screen.findByText(t.retiradaMotivo('Reclamação grave.'))).toBeInTheDocument();
    expect(await button('Aprovar ocupação')).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Liberar Diarista' })).not.toBeInTheDocument();
  });

  it('keeps the buttons off after a decision until the new status arrives, and reads the counter again', async () => {
    renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
    await seePicture('Selfie');
    const before = callsOf('admin_review_counts').length;
    // The decision was accepted, but the new reading of the registration has not brought it yet
    fake.rpcs.admin_review_document = () => ({ data: 'accepted', error: null });
    await user.click(await button('Aceitar: Selfie'));
    await waitFor(() => expect(callsOf('admin_review_counts').length).toBeGreaterThan(before));
    expect(await button('Aceitar: Selfie')).toBeDisabled();
    expect(await button('Devolver: Selfie')).toBeDisabled();
    expect(callsOf('admin_review_document')).toHaveLength(1);
  });

  it('takes the link away when the address expires, and offers the file again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
      await screen.findByRole('img', { name: 'Selfie' });
      await act(() => vi.advanceTimersByTimeAsync(301_000));
      expect(screen.queryByRole('link', { name: /Abrir em nova aba/ })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ver arquivo: Selfie' })).toBeInTheDocument();
      // The picture already on the page stays
      expect(screen.getByRole('img', { name: 'Selfie' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not release in one tap an occupation whose registry nobody checked in the council', async () => {
    for (const doc of world.tables.provider_documents) doc.status = 'accepted';
    world.tables.providers[0].status = 'approved';
    world.tables.provider_documents.push({ ...world.tables.provider_documents[0], id: 'e0000000-0000-4000-8000-000000000009', step: 'antecedentes', part: null });
    Object.assign(world.tables.provider_occupations[0], { registry_number: '123', registry_status: 'informed' });
    renderAdmin(`/admin/prestadores/${PROVIDER_ID}`);
    expect(await button('Aprovar ocupação')).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Liberar Diarista' })).not.toBeInTheDocument();
  });
});
