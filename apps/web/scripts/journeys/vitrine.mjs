// Journey "vitrine" (plan FD-06): the simple kit on one page, in the 4 looks the kit must survive at 390 px:
// normal, "Letras e botões maiores", light and dark. The page exists only in the preview and journey builds.
export const journey = {
  title: 'Vitrine do kit',
  session: null,
  async run(j) {
    const { page } = j;
    await j.goto('/vitrine');
    await page.getByRole('heading', { level: 1 }).waitFor();
    await j.step('normal');
    await page.getByRole('button', { name: 'Abrir folha inferior' }).click();
    await page.getByRole('dialog').waitFor();
    await j.step('folha-inferior');
    await page.keyboard.press('Escape');
    await page.getByRole('radio', { name: 'Diarista' }).check({ force: true });
    await page.getByRole('button', { name: 'Continuar' }).click();
    await j.step('uma-pergunta');
    await page.getByRole('switch', { name: 'Letras e botões maiores' }).first().click();
    await j.step('letras-maiores');
    await page.evaluate(() => localStorage.setItem('workeasy:theme', 'dark'));
    await page.reload();
    await page.getByRole('heading', { level: 1 }).waitFor();
    await j.step('escuro-letras-maiores');
    await page.getByRole('switch', { name: 'Letras e botões maiores' }).first().click();
    await j.step('escuro');
  },
};
