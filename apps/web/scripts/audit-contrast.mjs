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
// It also measures the edge of each text field and select (WCAG 2.1, 1.4.11, 3:1): the better of its
// border colour and its own fill against what is painted around it. A field with neither is measured by
// the box around it (a search bar, a chat composer) when that box is barely taller than the field.
//
// It measures the simple screens, which are the site since DD237. With --ui antiga it measures the ones from
// before, kept for a way back.
//
// With --session it measures, instead of the demo routes, the ride screens of a signed-in account. That
// needs the dev server pointed at a LOCAL Supabase (`npx supabase start`) whose simulation ride network is
// switched on, and a file with a session of a local test account (the JSON that
// POST /auth/v1/token?grant_type=password answers). The file goes to localStorage under --storage-key
// (`sb-<first label of the Supabase host>-auth-token`; `sb-127-auth-token` for 127.0.0.1). Never point it
// at the production project.
//
// What it does not measure: in demo mode, screens that need an account (demo mode shows their notice
// instead); hover and focus states, the map, icons and the borders of anything but fields, text over an
// <img> or a <video> (no measured screen has one), and anything a real device changes. The totals count a
// page again for each extra state (a tab, an opened form) it is measured in, and in demo mode six routes
// are the same kind of "needs an account" notice.
// Exit status: 0 with no failure, 1 with failures, 2 when it could not run or a screen or a state did
// not open.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};
const base = arg('base', 'http://localhost:5173').replace(/\/$/, '');
const theme = arg('theme', 'light');
const width = Number(arg('width', '390'));
const sessionFile = arg('session', '');
const storageKey = arg('storage-key', 'sb-127-auth-token');
const ui = arg('ui', 'nova');
if (!['light', 'dark'].includes(theme) || !['nova', 'antiga'].includes(ui) || !Number.isInteger(width) || width < 320 || !/^sb-[a-z0-9-]+-auth-token$/.test(storageKey)) {
  console.error('Uso: node scripts/audit-contrast.mjs [--theme light|dark] [--width 390] [--ui nova|antiga] [--base http://localhost:5173] [--session sessao.json --storage-key sb-127-auth-token]');
  process.exit(2);
}
let session = null;
if (sessionFile) {
  try {
    session = JSON.parse(readFileSync(sessionFile, 'utf8'));
  } catch (error) {
    console.error(`Não foi possível ler a sessão em ${sessionFile}: ${String(error).split('\n')[0]}`);
    process.exit(2);
  }
  if (typeof session?.access_token !== 'string' || typeof session?.refresh_token !== 'string') {
    console.error('A sessão precisa ter access_token e refresh_token (a resposta de /auth/v1/token).');
    process.exit(2);
  }
}

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.error('Playwright não está disponível aqui. Ele não é dependência deste projeto; rode onde estiver instalado.');
  process.exit(2);
}

// Demo-mode routes, each with a text that only the intended screen shows: an unknown address falls back to
// the home page or to an empty record, which would be measured as "no failure". `old` picks the text of a page
// that has one screen of each kind.
const old = ui === 'antiga';
const ROUTES = [
  ['/', old ? 'Como funciona o WorkEasy?' : 'Quero trabalhar'], ['/categorias', 'Todos os serviços'], ['/categorias/limpeza', 'Toque no que você precisa'],
  ['/servicos/diarista', 'Ver detalhes deste serviço'], ['/search', 'Todos os profissionais'], ['/health', 'especialistas encontrados'],
  ['/doctor/doc-1', 'Dr. Roberto Costa'], ['/profile/1', 'Serviços e Preços'], ['/dashboard', 'Olá, Maria Cliente'],
  ['/verification', 'Como será a verificação'], ['/register-provider', 'Cadastro de Profissional'],
  ['/teleconsultation/demo', 'Chat da Consulta'], ['/medical-records', 'Área restrita'], ['/termos', 'Termos de Uso'],
  ['/privacidade', 'Política de Privacidade'], ['/corridas', old ? 'Planejar corrida' : 'Escolher no mapa'], ['/corridas?exemplo=1', 'Trajeto de exemplo'], ['/entrar', 'Login ainda não disponível'],
  ['/pedido', 'Pedido online ainda não disponível'], ['/conta', 'Conta ainda não disponível'],
  ['/pedidos', 'Pedidos online ainda não disponíveis'], ['/pro', 'Ferramenta do profissional ainda não disponível'],
  ['/admin', 'Administração indisponível na demonstração'],
];

// Ride screens of a signed-in account (--session), with the text that shows the screen opened for an account
const ACCOUNT_ROUTES = [
  ['/corridas', old ? 'Planejar corrida' : 'Escolher no mapa'], ['/corridas/motorista?completo=1', 'Painel do motorista'],
  ['/corridas/modalidades', 'Modalidades de corrida'], ['/corridas/grupos', 'Grupos e pessoas de confiança'],
  ['/corridas/empresa', 'Criar conta de empresa'], ['/corridas/frota', 'Criar conta de frota'],
];

const tab = name => async page => { await page.getByRole('button', { name, exact: true }).click({ timeout: 4000 }); };
// Other states of a page that show text the first render does not: the whole page is measured again
const STATES = {
  '/doctor/doc-1': [['aba Convênios', tab('Convênios')], ['aba Opiniões', tab('Opiniões')]],
};
// The forms of the old rides page that open on a click, measured with the rest of the page
const ACCOUNT_STATES = !old ? {} : {
  '/corridas': [
    ['pedido de corrida aberto', async page => {
      const expand = page.getByRole('button', { name: 'Usar um trajeto já medido' });
      if (await expand.isVisible()) await expand.click();
      else await page.getByRole('button', { name: 'Buscar destino' }).click({ timeout: 4000 });
      await page.getByRole('heading', { name: 'Pedir corrida' }).waitFor({ timeout: 5000 });
    }],
    ['escolha dos pontos', async page => {
      await page.getByRole('button', { name: 'Fechar pedido' }).click({ timeout: 4000 });
      const map = page.getByRole('button', { name: 'Escolher pontos no mapa' });
      if (await map.isVisible()) await map.click();
      await page.getByPlaceholder('Rua, número ou lugar').first().waitFor({ timeout: 5000 });
    }],
  ],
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
  if (!root) return { total: 0, onGradient: 0, onPicture: 0, inFields: 0, edges: 0, failures: [] };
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
  // The edge of each field: its border, or its own fill, against what is painted around it (1.4.11, 3:1)
  let edges = 0;
  const contrast = (x, y) => { const a = luminance(x), b = luminance(y); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  for (const field of root.querySelectorAll('input, textarea, select')) {
    if (field.tagName === 'INPUT' && !typed.test(field.getAttribute('type') ?? '')) continue;
    const style = getComputedStyle(field);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue;
    const box = field.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    if (field.closest('.sr-only,[hidden],[aria-hidden="true"],:disabled,[aria-disabled="true"]')) continue;
    // A field with no fill and no border of its own sits in a box that draws its edge (a search bar, a
    // chat composer): that box is measured instead, when it is the nearest painted ancestor and barely
    // taller than the field
    const painted = element => {
      const look = getComputedStyle(element);
      const fill = parse(look.backgroundColor);
      const sides = ['Top', 'Right', 'Bottom', 'Left']
        .filter(side => parseFloat(look[`border${side}Width`]) >= 1 && look[`border${side}Style`] !== 'none')
        .map(side => parse(look[`border${side}Color`])).filter(colour => colour && colour[3] > 0);
      return { fill: fill ?? [0, 0, 0, 0], sides, look };
    };
    let edge = field, own = painted(field);
    if (own.fill[3] === 0 && own.sides.length === 0) {
      for (let e = field.parentElement, i = 0; e && i < 3; e = e.parentElement, i++) {
        const candidate = painted(e);
        if (candidate.fill[3] === 0 && candidate.sides.length === 0) continue;
        if (e.getBoundingClientRect().height <= box.height * 2.5 + 24) { edge = e; own = candidate; }
        break;
      }
    }
    const around = edge.parentElement ? backgrounds(edge.parentElement) : null;
    if (!around) continue;
    let worst = Infinity, worstAround = null;
    for (const outside of around.bases) {
      const ownFill = over(own.fill, outside);
      let best = contrast(ownFill, outside);
      for (const border of own.sides) best = Math.max(best, contrast(over(border, ownFill), outside));
      if (best < worst) { worst = best; worstAround = outside; }
    }
    edges++;
    if (worst < 3) {
      const label = field.labels?.[0]?.textContent || field.getAttribute('aria-label') || field.placeholder || field.name || '';
      const where = edge === field ? '[borda]' : '[borda da caixa do campo]';
      const key = `${where} ${String(edge.className).slice(0, 110)} | ${own.look.borderTopColor} sobre ${worstAround.slice(0, 3).map(Math.round).join(',')}`;
      failures.set(key, { count: (failures.get(key)?.count ?? 0) + 1, ratio: worst.toFixed(2), text: label.trim().slice(0, 40) });
    }
  }
  return { total, onGradient, onPicture, inFields, edges, failures: [...failures.entries()] };
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width, height: 844 } });
if (theme === 'dark') await context.addInitScript(() => { try { localStorage.setItem('workeasy:theme', 'dark'); } catch { /* storage off */ } });
if (old) await context.addInitScript(() => { try { sessionStorage.setItem('we-ui-2', 'antiga'); } catch { /* storage off */ } });
if (session) await context.addInitScript(([key, value]) => { try { localStorage.setItem(key, value); } catch { /* storage off */ } }, [storageKey, JSON.stringify(session)]);
const routes = session ? ACCOUNT_ROUTES : ROUTES;
const states = session ? ACCOUNT_STATES : STATES;
const dialogs = session ? {} : DIALOGS;
const page = await context.newPage();
const sum = { texts: 0, gradient: 0, picture: 0, fields: 0, edges: 0, dialog: 0, failures: 0, notOpened: 0 };
const report = (label, result) => {
  const failed = result.failures.reduce((count, [, failure]) => count + failure.count, 0);
  sum.texts += result.total; sum.gradient += result.onGradient; sum.picture += result.onPicture; sum.fields += result.inFields; sum.edges += result.edges; sum.failures += failed;
  console.log(`== ${label}: textos=${result.total} sobre gradiente=${result.onGradient} sobre imagem (não medido)=${result.onPicture} bordas de campo=${result.edges} falhas=${failed}`);
  for (const [key, failure] of result.failures) console.log(`   ${failure.ratio} x${failure.count} "${failure.text}"  ${key}`);
};
const attempt = async (label, action) => {
  try { await action(); } catch (error) { sum.notOpened++; console.log(`== ${label}: NÃO abriu (${String(error).split('\n')[0].slice(0, 100)})`); }
};

try {
  for (const [route, expected] of routes) {
    await page.goto(base + route, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    const shown = await page.evaluate(() => document.documentElement.dataset.theme || 'light');
    if (shown !== theme) throw new Error(`a página mostra o tema ${shown}, não ${theme}`);
    if (!(await page.evaluate(text => document.body.textContent.includes(text), expected))) throw new Error(`${route} não mostrou "${expected}"`);
    report(`${route} -> ${new URL(page.url()).pathname}`, await page.evaluate(measure, null));
    for (const [label, act] of states[route] ?? []) {
      await attempt(`${route} · ${label}`, async () => {
        await act(page);
        await page.waitForTimeout(400);
        report(`${route} · ${label}`, await page.evaluate(measure, null));
      });
    }
    if (dialogs[route]) {
      await attempt(`${route} · diálogo`, async () => {
        await dialogs[route](page);
        await page.waitForSelector('[role="dialog"]', { timeout: 4000 });
        const result = await page.evaluate(measure, '[role="dialog"]');
        sum.dialog += result.total;
        report(`${route} · diálogo aberto`, result);
      });
    }
  }
} catch (error) {
  const mode = session ? 'apontado para o Supabase local, com a rede de corridas de ensaio ligada' : 'em modo demonstração';
  console.error(`Não foi possível medir: ${String(error).split('\n')[0]}. O servidor de desenvolvimento está em ${base}, ${mode}?`);
  await browser.close();
  process.exit(2);
}
await browser.close();
console.log(`\nTOTAL ${session ? 'telas com conta' : 'demonstração'} telas=${ui} tema=${theme} largura=${width}: textos=${sum.texts} (sobre gradiente=${sum.gradient}, em campo ou placeholder=${sum.fields}, em diálogo=${sum.dialog}) ` +
  `bordas de campo=${sum.edges} sobre imagem, não medidos=${sum.picture} estados que não abriram=${sum.notOpened} falhas=${sum.failures}`);
process.exit(sum.failures > 0 ? 1 : sum.notOpened > 0 ? 2 : 0);
