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
    await page.getByLabel('Seu e-mail').fill('cliente@exemplo.invalid');
    await page.getByRole('checkbox', { name: /Termos de Uso/ }).check();
    await page.getByRole('checkbox', { name: /18 anos/ }).check();
    await j.step('e-mail-e-aceites');
    await page.getByRole('button', { name: 'Enviar código' }).click();
    await page.getByLabel('Código').waitFor();
    await j.step('codigo');
    if (!j.mock) {
      j.stop('o código chega por e-mail de verdade; o roteiro não o lê');
      return;
    }
    await page.getByLabel('Código').fill('123456');
    // On the new screen the sixth digit sends the code by itself (plan SC-04): there is no button left to press
    if (j.ui !== 'nova') {
      await j.step('codigo-digitado');
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    }
    await page.waitForURL(/\/conta/);
    await j.step('conta');
  },
};
