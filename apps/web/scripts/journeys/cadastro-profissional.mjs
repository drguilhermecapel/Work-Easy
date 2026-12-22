// Journey "cadastro de profissional" (plan, section 9: "cadastrar-se para trabalhar"): from the page for
// professionals to the record created and the list of what is left to send.
//
// In --mock the account is a fake new person without a professional record (fixtures/comum.json, users.novo)
// and become_provider is answered by fixtures/cadastro-profissional.json. Known limit: sending documents
// and the face picture needs real files and storage, so with --ui atual the journey stops at the checklist.
//
// With --ui nova (plans QT-02 and QT-04) it goes on: the four answers, the document, the selfie, the registration
// sent and the background-check guide, with the picture of the site standing for each photo.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PICTURE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'og-image.png');

/** The registration as the database would tell it: what was sent, the plan and the status. */
const mockRegistration = async page => {
  const id = '00000000-0000-4000-8000-000000000003';
  const sent = new Set();
  let status = 'draft';
  let created = false;
  const answer = body => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
  const state = key => ({ state: sent.has(key) ? 'submitted' : 'missing', rejection_reason: null });
  const on = (path, build) => page.route(url => url.pathname.includes(path), route => (route.request().method() === 'OPTIONS' ? route.fulfill(answer({})) : route.fulfill(answer(build(route.request())))));
  await on('/rest/v1/providers', () =>
    created ? { id, user_id: id, display_name: 'Diarista de Teste', slug: 'diarista-de-teste', bio: null, avatar_path: null, status, plan: 'free', base_neighborhood_id: null, accepts_platform_requests: true, created_at: new Date().toISOString(), review_due_at: status === 'pending_review' ? '2099-12-24' : null } : null,
  );
  await on('/rest/v1/rpc/start_provider', () => {
    created = true;
    return { provider_id: id, slug: 'diarista-de-teste', created: true };
  });
  // start_provider stores the neighborhoods; without them the registration is not sent by itself
  await on('/rest/v1/provider_neighborhoods', () => (created ? [{ neighborhood_id: '00000000-0000-4000-8000-0000000b0005' }] : []));
  await on('/rest/v1/rpc/submit_provider_for_review', () => (status = 'pending_review'));
  await on('/rest/v1/rpc/provider_verification_plan', () => ({
    progressive: true,
    steps: [
      { step: 'documento_selfie', stage: 'entrada', state: 'missing', rejection_reason: null, occupations: [], parts: ['documento', 'selfie'].map(part => ({ part, ...state(part) })) },
      { step: 'antecedentes', stage: 'aprovacao', ...state('antecedentes'), occupations: [], parts: [] },
    ],
  }));
  await on('/functions/v1/provider-document-upload', request => {
    const form = request.postDataBuffer()?.toString('latin1') ?? '';
    const step = /name="step"\r\n\r\n(\w+)/.exec(form)?.[1] ?? '';
    const part = /name="part"\r\n\r\n(\w+)/.exec(form)?.[1] ?? null;
    sent.add(part ?? step);
    return { ok: true, data: { id: `doc-${sent.size}`, step, part, storage_path: 'x', status: 'submitted', rejection_reason: null, expires_at: null, created_at: new Date().toISOString() } };
  });
};

const newScreens = async j => {
  const { page } = j;
  if (!j.mock) return j.stop('Com a tela nova, o cadastro só é percorrido em --mock.');
  await mockRegistration(page);
  // Headless Chromium on Linux reports a mouse even with hasTouch: say it is a phone, so the camera button shows
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = query => (query === '(pointer: coarse)' ? { ...real('all'), matches: true } : real(query));
  });
  await j.goto('/pro/cadastro');
  await j.step('cadastro');
  await page.getByLabel('Seu nome').fill('Diarista de Teste');
  await page.getByLabel('O que você faz?').fill('faxina');
  await page.getByText('Diarista', { exact: true }).first().click();
  await page.getByLabel(/Em que bairro/).fill('Saúde');
  await page.getByText('Saúde', { exact: true }).first().click();
  await page.getByLabel(/Celular/).fill('11 90000-0003');
  await j.step('respostas');
  await page.getByRole('button', { name: 'Criar meu cadastro' }).click();
  const send = async (title, label, open = 'Abrir a câmera') => {
    await page.getByRole('heading', { name: title }).waitFor();
    await j.step(label);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: open }).click()]);
    await chooser.setFiles(PICTURE);
    await page.getByRole('button', { name: 'Usar esta' }).waitFor();
    await j.step(`${label}-conferir`);
    await page.getByRole('button', { name: 'Usar esta' }).click();
  };
  await send('Foto do seu documento', 'documento');
  await send('Agora uma selfie', 'selfie');
  await page.getByRole('heading', { name: 'Cadastro enviado' }).waitFor();
  await page.getByRole('button', { name: 'Ler texto completo' }).click();
  await j.step('autorizacao');
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox', { name: /Autorizo/ }).check();
  await send('Certidão de antecedentes', 'antecedentes', 'Escolher um arquivo');
  await page.getByText('Você não precisa fazer nada agora.').waitFor();
  await j.step('nada-a-fazer');
  // Plan QT-07: the home says what to do while the registration is analyzed
  await j.goto('/pro');
  await page.getByRole('heading', { name: 'O seu cadastro está em análise' }).waitFor();
  await j.step('inicio');
  // Plan QT-08: what is not of every day is one tap away
  await page.getByRole('link', { name: 'Mais', exact: true }).click();
  await page.getByRole('heading', { name: 'Seu trabalho' }).waitFor();
  await j.step('mais');
};

export const journey = {
  title: 'Cadastro de profissional',
  session: 'novo',
  limit: 'O envio de documento e foto do rosto precisa de arquivo e armazenamento reais; na tela atual a jornada termina na lista do que falta; na nova, imagem e armazenamento são de mentira.',
  async run(j) {
    const { page } = j;
    await j.goto('/para-profissionais');
    await j.step('para-profissionais');
    if (j.ui === 'nova') return newScreens(j);
    await j.goto('/pro/cadastro');
    await j.step('cadastro');
    await page.getByLabel('Nome de exibição').fill('Diarista de Teste');
    await j.step('nome');
    await page.getByLabel(/Ocupação principal/).fill('diarista');
    await j.step('busca-ocupacao');
    await page.getByRole('button', { name: /^Diarista/ }).first().click();
    await j.step('ocupacao-escolhida');
    await page.getByRole('button', { name: 'Criar cadastro' }).click();
    await page.getByRole('button', { name: 'Criar cadastro' }).waitFor({ state: 'detached' });
    await j.step('cadastro-criado');
  },
};
