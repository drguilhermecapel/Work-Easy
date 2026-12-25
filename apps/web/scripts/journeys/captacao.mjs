// Journey "páginas de captação": the three public pages that bring people in. First as they open, with the way to
// start whole on the first screen; then with every folded part open, to measure the text under them.
// They have no old and new version, so --ui nova only adds the check of the 16 px text.
const WAY_TO_START = {
  '/para-profissionais': 'Prestar serviços',
  '/para-familias': 'Pedir um cuidador de idosos',
  '/como-funciona': 'Fazer um pedido',
};

export const journey = {
  title: 'Páginas de captação',
  session: null,
  async run(j) {
    const { page } = j;
    for (const [path, name] of Object.entries(WAY_TO_START)) {
      await j.goto(path);
      await page.getByRole('navigation', { name: 'Veja também' }).waitFor();
      await j.step(path.slice(1));
      // Its lower edge: neither below the screen nor under the bar at the bottom
      const reached = await page.getByRole('main').getByRole('link', { name }).first().evaluate(link => {
        const { left, width, bottom } = link.getBoundingClientRect();
        return link.contains(document.elementFromPoint(left + width / 2, bottom - 4));
      });
      if (!reached) throw new Error(`${path}: "${name}" não está inteiro na primeira tela`);
      await page.evaluate(() => document.querySelectorAll('main details').forEach(item => { item.open = true; }));
      await j.step(`${path.slice(1)}-aberta`);
    }
  },
};
