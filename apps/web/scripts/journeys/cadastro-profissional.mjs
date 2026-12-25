// Journey "cadastro de profissional" (plan, section 9: "cadastrar-se para trabalhar"): from the page for
// professionals to the record created and the list of what is left to send, by somebody who has no account yet.
//
// In --mock the code signs in a fake new person, without a name, a phone or a professional record, and
// become_provider is answered by fixtures/cadastro-profissional.json. Known limit: sending documents and the face
// picture needs real files and storage, so with --ui atual the journey stops at the checklist.
//
// With --ui nova (plans QT-02 and QT-04) the questions come before the sign-in, which creates the registration by
// itself. It goes on with the files production asks for today (the steps by stage are off), the registration sent and
// the screen that says there is nothing to do, with the picture of the site standing for each photo. In --base it
// stops before the last answer leaves the device: nothing is created, and the code cannot be read by a script.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PICTURE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'og-image.png');
const EMAIL = 'cadastro@exemplo.invalid';
const FILES = 4;

/** The registration as the database would tell it: what was sent, the plan and the status. */
const mockRegistration = async page => {
  const id = '00000000-0000-4000-8000-000000000004';
  const sent = new Set();
  let status = 'draft';
  let started = null;
  const answer = body => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
  const state = key => ({ state: sent.has(key) ? 'submitted' : 'missing', rejection_reason: null });
  const on = (path, build) => page.route(url => url.pathname.includes(path), route => (route.request().method() === 'OPTIONS' ? route.fulfill(answer({})) : route.fulfill(answer(build(route.request())))));
  await on('/rest/v1/providers', () =>
    started ? { id, user_id: id, display_name: started.p_display_name, slug: 'diarista-de-teste', bio: null, avatar_path: null, status, plan: 'free', base_neighborhood_id: null, accepts_platform_requests: true, created_at: new Date().toISOString(), review_due_at: status === 'pending_review' ? '2099-12-24' : null } : null,
  );
  await on('/rest/v1/rpc/start_provider', request => {
    started = request.postDataJSON();
    return { provider_id: id, slug: 'diarista-de-teste', created: true };
  });
  // start_provider stores the neighborhoods; without them the registration is not sent by itself
  await on('/rest/v1/provider_neighborhoods', () => (started ? [{ neighborhood_id: started.p_neighborhood }] : []));
  await on('/rest/v1/rpc/submit_provider_for_review', () => (status = 'pending_review'));
  await on('/rest/v1/rpc/provider_verification_plan', () => ({
    progressive: false,
    steps: [
      { step: 'documento_selfie', stage: 'entrada', state: 'missing', rejection_reason: null, occupations: ['diarista'], parts: ['documento', 'selfie'].map(part => ({ part, ...state(part) })) },
      { step: 'cadastro_fiscal', stage: 'entrada', ...state('cadastro_fiscal'), occupations: ['diarista'], parts: [] },
      { step: 'antecedentes', stage: 'entrada', ...state('antecedentes'), occupations: ['diarista'], parts: [] },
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
  const next = () => page.getByRole('button', { name: 'Continuar', exact: true }).click();
  const question = name => page.getByRole('heading', { name, exact: true }).waitFor();
  if (j.mock) await mockRegistration(page);
  // Headless Chromium on Linux reports a mouse even with hasTouch: say it is a phone, so the camera button shows
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = query => (query === '(pointer: coarse)' ? { ...real('all'), matches: true } : real(query));
  });
  await j.goto('/para-profissionais');
  await j.step('para-profissionais');
  await page.getByRole('link', { name: /^Prestar serviços/ }).click();

  await question('O que você faz?');
  await j.step('o-que-voce-faz');
  await page.getByLabel('O que você faz?').fill('faço faxina');
  await page.getByRole('button', { name: 'Diarista', exact: true }).waitFor();
  await j.step('o-que-voce-faz-escrito');
  // A tap on an option goes on by itself
  await page.getByRole('button', { name: 'Diarista', exact: true }).click();
  await question('Em que bairro você trabalha?');
  await j.step('bairro');
  await page.getByLabel('Em que bairro você trabalha?').fill('saude');
  await page.getByRole('button', { name: 'Saúde', exact: true }).waitFor();
  await j.step('bairro-escrito');
  await page.getByRole('button', { name: 'Saúde', exact: true }).click();
  await question('Qual é o seu nome?');
  await page.getByLabel('Qual é o seu nome?').fill('Diarista de Teste');
  await j.step('nome');
  await next();
  await question('Qual é o seu celular?');
  await page.getByLabel('Qual é o seu celular?').fill('11 90000-0004');
  await j.step('celular');
  if (!j.mock) return j.stop('o código chega por e-mail de verdade; o roteiro não o lê');
  await next();

  await page.getByLabel('Qual é o seu e-mail?').fill(EMAIL);
  await j.step('e-mail');
  await page.getByRole('button', { name: 'Receber código' }).click();
  await page.getByLabel('Digite o código').waitFor();
  await j.step('codigo');
  await page.getByLabel('Digite o código').fill('123456');
  await page.getByRole('checkbox', { name: /Termos de Uso/ }).check();
  await page.getByRole('checkbox', { name: /18 anos/ }).check();
  await j.step('aceite');
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();

  // No second form: the first document opens by itself
  await page.getByText('Pronto, o seu cadastro foi criado.').waitFor();
  const send = async (number, label, open = 'Abrir a câmera') => {
    await page.getByText(`Passo ${number} de ${FILES}`, { exact: true }).waitFor();
    await j.step(label);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: open }).click()]);
    await chooser.setFiles(PICTURE);
    await page.getByRole('button', { name: 'Usar esta' }).waitFor();
    await j.step(`${label}-conferir`);
    await page.getByRole('button', { name: 'Usar esta' }).click();
  };
  await send(1, 'documento');
  await send(2, 'selfie');
  await send(3, 'cpf');
  await page.getByText(`Passo ${FILES} de ${FILES}`, { exact: true }).waitFor();
  // Where the certificate starts by asking whether the person has it, the authorization comes after the answer
  const hasIt = page.getByRole('button', { name: /^Já tenho/ });
  if (await hasIt.isVisible()) {
    await j.step('certidao');
    await hasIt.click();
  }
  await page.getByRole('button', { name: 'Ler texto completo' }).click();
  await j.step('autorizacao');
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox', { name: /Autorizo/ }).check();
  await send(FILES, 'antecedentes', 'Escolher um arquivo');
  await page.getByRole('heading', { name: 'Cadastro enviado' }).waitFor();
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

const oldScreens = async j => {
  const { page } = j;
  await j.goto('/para-profissionais');
  await j.step('para-profissionais');
  await j.goto('/pro/cadastro');
  // The old registration only opens to who is signed in
  await page.getByLabel('Seu e-mail').fill(EMAIL);
  await page.getByRole('checkbox', { name: /Termos de Uso/ }).check();
  await page.getByRole('checkbox', { name: /18 anos/ }).check();
  await page.getByRole('button', { name: 'Enviar código' }).click();
  await page.getByLabel('Código').waitFor();
  if (!j.mock) return j.stop('o código chega por e-mail de verdade; o roteiro não o lê');
  await page.getByLabel('Código').fill('123456');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByLabel('Nome de exibição').waitFor();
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
};

export const journey = {
  title: 'Cadastro de profissional',
  session: null,
  limit: 'O envio de documento e foto do rosto precisa de arquivo e armazenamento reais; na tela atual a jornada termina na lista do que falta; na nova, imagem e armazenamento são de mentira.',
  run: j => (j.ui === 'nova' ? newScreens(j) : oldScreens(j)),
};
