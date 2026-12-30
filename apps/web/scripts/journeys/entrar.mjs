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
    await page.getByLabel('Qual é o seu e-mail?').fill('cliente@exemplo.invalid');
    await j.step('e-mail');
    await page.getByRole('button', { name: 'Receber código' }).click();
    const code = page.getByLabel('Digite o código');
    await code.waitFor();
    await j.step('codigo');
    if (!j.mock) {
      j.stop('o código chega por e-mail de verdade; o roteiro não o lê');
      return;
    }
    await code.fill('123456');
    // The sixth digit sends the code by itself; whoever never accepted the terms accepts them now
    await page.getByRole('heading', { name: 'Você entrou. Falta só isto:' }).waitFor();
    await j.step('aceite');
    await page.getByRole('checkbox', { name: /Termos de Uso/ }).check();
    await page.getByRole('checkbox', { name: /18 anos/ }).check();
    await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
    await page.waitForURL(/\/conta/);
    await j.step('conta');
  },
};
