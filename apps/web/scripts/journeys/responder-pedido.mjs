// Journey "responder a um pedido" (plan, section 9: "responder a um pedido"): an approved professional opens
// the open requests of the area, writes a proposal and sends it.
//
// In --mock the account is a fake approved professional and the requests are fixed (fixtures/responder-pedido.json).
// In --base it needs --storage-state of the approved test professional of the rehearsal project, and an open request
// in the area; without the state it stops at the sign-in screen.
export const journey = {
  title: 'Responder a um pedido',
  session: 'profissional',
  async run(j) {
    const { page } = j;
    await j.goto('/pro');
    await j.step('painel');
    await j.goto('/pro/pedidos');
    if (/\/entrar/.test(page.url())) {
      await j.step('entrar');
      j.stop('precisa de uma conta de profissional aprovado (--storage-state)');
      return;
    }
    await j.step('pedidos-abertos');
    await page.getByRole('button', { name: 'Enviar proposta' }).first().click();
    await j.step('proposta');
    await page.getByLabel('Seu preço (R$)').first().fill('180');
    await page.getByLabel(/Mensagem para o cliente/).first().fill('Levo os produtos de limpeza. Posso ir no sábado às 8h.');
    await j.step('proposta-preenchida');
    await page.locator('form[aria-label="Enviar proposta"]').getByRole('button', { name: /Enviar/ }).click();
    await page.locator('form[aria-label="Enviar proposta"]').waitFor({ state: 'detached' });
    await j.step('proposta-enviada');
  },
};
