// Journey "páginas de captação": the three public pages that bring people in, whole, with every folded part open.
// They have no old and new version, so --ui nova only adds the check of the 16 px text.
export const journey = {
  title: 'Páginas de captação',
  session: null,
  async run(j) {
    const { page } = j;
    for (const path of ['/para-profissionais', '/para-familias', '/como-funciona']) {
      await j.goto(path);
      await page.getByRole('navigation', { name: 'Veja também' }).waitFor();
      await page.evaluate(() => document.querySelectorAll('main details').forEach(item => { item.open = true; }));
      await j.step(path.slice(1));
    }
  },
};
