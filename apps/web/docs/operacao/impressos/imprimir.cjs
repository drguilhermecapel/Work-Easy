// HTML -> PDF (tamanho da @page) ou PNG (largura e altura em pixels), pelo Chromium do Playwright.
// Uso: node imprimir.cjs pdf|png entrada.html saida [largura altura]
const { chromium } = require('playwright');
const [, , tipo, entrada, saida, largura, altura] = process.argv;
(async () => {
  const navegador = await chromium.launch();
  const tela = { width: Number(largura) || 1280, height: Number(altura) || 720 };
  const pagina = await navegador.newPage({ viewport: tela, deviceScaleFactor: 1 });
  await pagina.goto(`file://${entrada}`);
  await pagina.evaluate(() => document.fonts.ready);
  if (tipo === 'pdf') await pagina.pdf({ path: saida, preferCSSPageSize: true, printBackground: true });
  else await pagina.screenshot({ path: saida, clip: { x: 0, y: 0, ...tela } });
  await navegador.close();
})().catch(erro => { console.error(erro); process.exit(1); });
