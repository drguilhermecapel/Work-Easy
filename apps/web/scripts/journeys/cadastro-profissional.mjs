// Journey "cadastro de profissional" (plan, section 9: "cadastrar-se para trabalhar"): from the page for
// professionals to the record created and the list of what is left to send.
//
// In --mock the account is a fake new person without a professional record (fixtures/comum.json, users.novo)
// and become_provider is answered by fixtures/cadastro-profissional.json. Known limit: sending documents
// and the face picture needs real files and storage, so the journey stops at the checklist.
export const journey = {
  title: 'Cadastro de profissional',
  session: 'novo',
  limit: 'O envio de documento e foto do rosto precisa de arquivo e armazenamento reais; a jornada termina na lista do que falta.',
  async run(j) {
    const { page } = j;
    await j.goto('/para-profissionais');
    await j.step('para-profissionais');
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
