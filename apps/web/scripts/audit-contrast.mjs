// Measures the contrast of every visible text of the demo-mode screens, in a headless browser.
//
//   npm run dev                                   (demo mode: no Supabase variables)
//   node scripts/audit-contrast.mjs --theme dark --width 390 [--base http://localhost:5173]
//
// It needs Playwright, which is NOT a dependency of this project and is not installed by `npm ci`:
// run it where Playwright is available (NODE_PATH or a global install). It is not part of the CI.
//
// What it measures: for each text node, and for the placeholder or the value of each text field and
// select, the colour of the text against what is painted under it, with the WCAG 2.1 AA thresholds
// (4.5:1, or 3:1 for text of 24 px, or 18.66 px in bold). Under a gradient the text is measured against
// every colour stop and the worst one counts. Text over a CSS background picture is counted apart and
// not measured. Disabled controls (and everything inside a disabled fieldset) and hidden text are skipped.
//
// What it does not measure: screens that need an account (demo mode shows their notice instead),
// hover and focus states, the map, borders and icons, text over an <img> or a <video> (no demo screen
// has one), and anything a real device changes. The totals count a page again for each extra state
// (a tab) it is measured in, and six routes are the same kind of "needs an account" notice.
// Exit status: 0 with no failure, 1 with failures, 2 when it could not run or a screen or a state did
// not open.
import { createRequire } from 'node:module';

const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};
const base = arg('base', 'http://localhost:5173').replace(/\/$/, '');
const theme = arg('theme', 'light');
const width = Number(arg('width', '390'));
if (!['light', 'dark'].includes(theme) || !Number.isInteger(width) || width < 320) {
  console.error('Uso: node scripts/audit-contrast.mjs [--theme light|dark] [--width 390] [--base http://localhost:5173]');
  process.exit(2);
}

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.error('Playwright não está disponível aqui. Ele não é dependência deste projeto; rode onde estiver instalado.');
  process.exit(2);
}

// Demo-mode routes, each with a text that only the intended screen shows: an unknown address falls back to
// the home page or to an empty record, which would be measured as "no failure".
const ROUTES = [
  ['/', 'Como funciona o WorkEasy?'], ['/categorias', 'Todas as categorias'], ['/categorias/limpeza', 'Serviços desta área'],
  ['/servicos/diarista', 'Como se contrata'], ['/search', 'Todos os profissionais'], ['/health', 'especialistas encontrados'],
  ['/doctor/doc-1', 'Dr. Roberto Costa'], ['/profile/1', 'Serviços e Preços'], ['/dashboard', 'Olá, Maria Cliente'],
  ['/verification', 'Como será a verificação'], ['/register-provider', 'Cadastro de Profissional'],
  ['/teleconsultation/demo', 'Chat da Consulta'], ['/medical-records', 'Área restrita'], ['/termos', 'Termos de Uso'],
  ['/privacidade', 'Política de Privacidade'], ['/corridas', 'Trajeto de exemplo'], ['/entrar', 'Login ainda não disponível'],
  ['/pedido', 'Pedido online ainda não disponível'], ['/conta', 'Conta ainda não disponível'],
  ['/pedidos', 'Pedidos online ainda não disponíveis'], ['/pro', 'Ferramenta do profissional ainda não disponível'],
  ['/admin', 'Administração indisponível na demonstração'],
];

const tab = name => async page => { await page.getByRole('button', { name, exact: true }).click({ timeout: 4000 }); };
// Other states of a page that show text the first render does not: the whole page is measured again
const STATES = {
  '/doctor/doc-1': [['aba Convênios', tab('Convênios')], ['aba Opiniões', tab('Opiniões')]],
};
// What opens a dialog on a page; only the dialog is measured then
const DIALOGS = {
  // Today's slots may all be past: go to the next day until one can be chosen
  '/doctor/doc-1': async page => {
    const slot = page.locator('button:not([disabled])', { hasText: /^\d{2}:\d{2}$/ }).first();
    for (let i = 0; i < 3 && !(await slot.isVisible().catch(() => false)); i++) {
      await page.locator('button.p-1.rounded-sm:not([disabled])').last().click({ timeout: 3000 });
    }
    await slot.click({ timeout: 5000 });
  },
  // On a phone the chat panel covers the call controls: it is closed first, the way a person would
  '/teleconsultation/demo': async page => {
    const close = page.locator('button.md\\:hidden.rounded-full').first();
    if (await close.isVisible().catch(() => false)) await close.click({ timeout: 3000 });
    await page.getByRole('button', { name: 'Encerrar chamada' }).click({ timeout: 5000 });
  },
};

// Runs in the page. `scope` is a selector, or null for the whole body.
const measure = scope => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const parsed = new Map();
  // Any CSS colour (oklch included) to [r, g, b, alpha], by painting one pixel
  const parse = colour => {
    if (!colour) return null;
    if (parsed.has(colour)) return parsed.get(colour);
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = '#000';
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    const data = context.getImageData(0, 0, 1, 1).data;
    const alpha = data[3] / 255;
    const value = alpha === 0 ? [0, 0, 0, 0] : [data[0], data[1], data[2], alpha];
    parsed.set(colour, value);
    return value;
  };
  const luminance = ([r, g, b]) => {
    const channel = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };
  const over = (top, bottom) => {
    const a = top[3];
    return [top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a), top[2] * a + bottom[2] * (1 - a), 1];
  };
  const stops = image => (image.match(/(?:rgba?|oklch|oklab|lab|lch|hsla?|color)\((?:[^()]|\([^()]*\))*\)|#[0-9a-f]{3,8}\b/gi) || [])
    .map(parse).filter(Boolean);
  // The backgrounds an element may sit on: one for plain colours, one per colour stop under a gradient; null under a picture
  const backgrounds = element => {
    const layers = [];
    for (let e = element; e; e = e.parentElement) {
      const style = getComputedStyle(e);
      let opaque = false;
      if (style.backgroundImage && style.backgroundImage !== 'none') {
        if (/url\(/.test(style.backgroundImage)) return null;
        const list = stops(style.backgroundImage);
        if (!list.length) return null;
        layers.push(list);
        opaque = list.every(colour => colour[3] >= 1);
      }
      const colour = parse(style.backgroundColor);
      if (colour && colour[3] > 0) {
        layers.push([colour]);
        if (colour[3] >= 1) opaque = true;
      }
      if (opaque) break;
    }
    let bases = [[255, 255, 255, 1]];
    const page = parse(getComputedStyle(document.documentElement).backgroundColor);
    if (page && page[3] > 0) bases = [over(page, bases[0])];
    for (let i = layers.length - 1; i >= 0; i--) {
      const next = [];
      for (const under of bases) for (const colour of layers[i]) next.push(over(colour, under));
      bases = next.slice(0, 64);
    }
    return { bases, gradient: layers.some(layer => layer.length > 1) };
  };

  const root = scope ? document.querySelector(scope) : document.body;
  if (!root) return { total: 0, onGradient: 0, onPicture: 0, inFields: 0, failures: [] };
  const failures = new Map();
  let total = 0, onGradient = 0, onPicture = 0, inFields = 0;
  // One piece of text: `colour` and `ownOpacity` are those of the text itself (a placeholder has its own)
  const check = (element, colour, ownOpacity, shownText, kind) => {
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return;
    const box = element.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return;
    if (element.closest('.sr-only,[hidden],[aria-hidden="true"],:disabled,[aria-disabled="true"]')) return;
    const text = parse(colour);
    const under = backgrounds(element);
    if (!under) { onPicture++; return; }
    if (!text) return;
    let opacity = ownOpacity;
    for (let e = element; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
    let worst = Infinity, worstUnder = null;
    for (const background of under.bases) {
      const shown = over([text[0], text[1], text[2], text[3] * opacity], background);
      const a = luminance(shown), b = luminance(background);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < worst) { worst = ratio; worstUnder = background; }
    }
    const size = parseFloat(style.fontSize);
    const needed = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
    total++;
    if (kind) inFields++;
    if (under.gradient) onGradient++;
    if (worst < needed) {
      const key = `${kind ? `[${kind}] ` : ''}${under.gradient ? '[gradiente] ' : ''}${String(element.className).slice(0, 110)} | ${colour} sobre ${worstUnder.slice(0, 3).map(Math.round).join(',')}`;
      failures.set(key, { count: (failures.get(key)?.count ?? 0) + 1, ratio: worst.toFixed(2), text: shownText.trim().slice(0, 40) });
    }
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim() || !node.parentElement) continue;
    // The text of an <option> and of a <textarea> is measured with its field, below
    if (node.parentElement.closest('select, textarea')) continue;
    check(node.parentElement, getComputedStyle(node.parentElement).color, 1, node.textContent, '');
  }
  // Text fields and selects hold no text node: the value, or the placeholder while the field is empty
  const typed = /^(text|search|email|tel|url|password|number|date|datetime-local|time|month|week|)$/;
  for (const field of root.querySelectorAll('input, textarea, select')) {
    if (field.tagName === 'INPUT' && !typed.test(field.getAttribute('type') ?? '')) continue;
    if (field.tagName === 'SELECT') {
      check(field, getComputedStyle(field).color, 1, field.selectedOptions[0]?.textContent ?? '', 'campo');
    } else if (field.value) {
      check(field, getComputedStyle(field).color, 1, field.value, 'campo');
    } else if (field.placeholder) {
      const placeholder = getComputedStyle(field, '::placeholder');
      check(field, placeholder.color, Number(placeholder.opacity), field.placeholder, 'placeholder');
    }
  }
  return { total, onGradient, onPicture, inFields, failures: [...failures.entries()] };
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width, height: 844 } });
if (theme === 'dark') await context.addInitScript(() => { try { localStorage.setItem('workeasy:theme', 'dark'); } catch { /* storage off */ } });
const page = await context.newPage();
const sum = { texts: 0, gradient: 0, picture: 0, fields: 0, dialog: 0, failures: 0, notOpened: 0 };
const report = (label, result) => {
  const failed = result.failures.reduce((count, [, failure]) => count + failure.count, 0);
  sum.texts += result.total; sum.gradient += result.onGradient; sum.picture += result.onPicture; sum.fields += result.inFields; sum.failures += failed;
  console.log(`== ${label}: textos=${result.total} sobre gradiente=${result.onGradient} sobre imagem (não medido)=${result.onPicture} falhas=${failed}`);
  for (const [key, failure] of result.failures) console.log(`   ${failure.ratio} x${failure.count} "${failure.text}"  ${key}`);
};
const attempt = async (label, action) => {
  try { await action(); } catch (error) { sum.notOpened++; console.log(`== ${label}: NÃO abriu (${String(error).split('\n')[0].slice(0, 100)})`); }
};

try {
  for (const [route, expected] of ROUTES) {
    await page.goto(base + route, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    const shown = await page.evaluate(() => document.documentElement.dataset.theme || 'light');
    if (shown !== theme) throw new Error(`a página mostra o tema ${shown}, não ${theme}`);
    if (!(await page.evaluate(text => document.body.textContent.includes(text), expected))) throw new Error(`${route} não mostrou "${expected}"`);
    report(`${route} -> ${new URL(page.url()).pathname}`, await page.evaluate(measure, null));
    for (const [label, act] of STATES[route] ?? []) {
      await attempt(`${route} · ${label}`, async () => {
        await act(page);
        await page.waitForTimeout(400);
        report(`${route} · ${label}`, await page.evaluate(measure, null));
      });
    }
    if (DIALOGS[route]) {
      await attempt(`${route} · diálogo`, async () => {
        await DIALOGS[route](page);
        await page.waitForSelector('[role="dialog"]', { timeout: 4000 });
        const result = await page.evaluate(measure, '[role="dialog"]');
        sum.dialog += result.total;
        report(`${route} · diálogo aberto`, result);
      });
    }
  }
} catch (error) {
  console.error(`Não foi possível medir: ${String(error).split('\n')[0]}. O servidor de desenvolvimento está em ${base}, em modo demonstração?`);
  await browser.close();
  process.exit(2);
}
await browser.close();
console.log(`\nTOTAL tema=${theme} largura=${width}: textos=${sum.texts} (sobre gradiente=${sum.gradient}, em campo ou placeholder=${sum.fields}, em diálogo=${sum.dialog}) ` +
  `sobre imagem, não medidos=${sum.picture} estados que não abriram=${sum.notOpened} falhas=${sum.failures}`);
process.exit(sum.failures > 0 ? 1 : sum.notOpened > 0 ? 2 : 0);
