// Journey "entrar" (plan, section 9: receiving and typing the code is part of every task): from the sign-in
// screen, with the code sent by e-mail, to the account screen.
//
// In --mock the code is accepted by fixtures (any 6 digits) and the session is a fake test client
// (fixtures/comum.json); the acceptance of the terms is stored by the in-memory API. In --base a real code
// arrives by e-mail to a test account and cannot be typed by a script: the journey stops on the code screen.
export const journey = {
  title: 'Entrar',
  session: null,
  async run(j) {
    const { page } = j;
    await j.goto('/');
    await j.step('inicio');
    await j.goto('/entrar?next=%2Fconta');
    await j.step('entrar');
    // The simple screen asks one thing at a time (DD237); the old one asks for the boxes before the code
    const simple = j.ui === 'nova';
    const accept = async () => {
      await page.getByRole('checkbox', { name: /Termos de Uso/ }).check();
      await page.getByRole('checkbox', { name: /18 anos/ }).check();
    };
    await page.getByLabel(simple ? 'Qual é o seu e-mail?' : 'Seu e-mail').fill('cliente@exemplo.invalid');
    if (!simple) await accept();
    await j.step('e-mail');
    await page.getByRole('button', { name: simple ? 'Receber código' : 'Enviar código' }).click();
    const code = page.getByLabel(simple ? 'Digite o código' : 'Código');
    await code.waitFor();
    await j.step('codigo');
    if (!j.mock) {
      j.stop('o código chega por e-mail de verdade; o roteiro não o lê');
      return;
    }
    await code.fill('123456');
    if (simple) {
      // The sixth digit sends the code by itself; whoever never accepted the terms accepts them now
      await page.getByRole('heading', { name: 'Você entrou. Falta só isto:' }).waitFor();
      await j.step('aceite');
      await accept();
      await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
    } else {
      await j.step('codigo-digitado');
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    }
    await page.waitForURL(/\/conta/);
    await j.step('conta');
  },
};
