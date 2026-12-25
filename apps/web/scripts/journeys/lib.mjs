// Shared pieces of the journey runner (scripts/journeys/run.mjs, plan FD-02): the static server of the local
// build, the network rules of --mock, and the measurements made in the real DOM of each captured step.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.pmtiles': 'application/octet-stream',
};

/**
 * Serves a build directory on 127.0.0.1 (a free port). A path without a file falls back to its prerendered
 * index.html, then to the root index.html (the app routes on the client), like Cloudflare Pages does.
 */
export const serveDist = dist =>
  new Promise((resolvePromise, reject) => {
    const root = resolve(dist);
    if (!existsSync(join(root, 'index.html'))) {
      reject(new Error(`sem ${join(root, 'index.html')}: gere o build antes`));
      return;
    }
    const fileFor = pathname => {
      const clean = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
      const candidates = [join(root, clean), join(root, clean, 'index.html'), join(root, `${clean}.html`)];
      for (const path of candidates) {
        if ((path === root || path.startsWith(root + sep)) && existsSync(path) && statSync(path).isFile()) return path;
      }
      return join(root, 'index.html');
    };
    const server = createServer((req, res) => {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost');
      const path = fileFor(pathname);
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      createReadStream(path).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolvePromise({ url: `http://127.0.0.1:${port}`, close: () => new Promise(done => server.close(() => done())) });
    });
  });

/** "now+7d" anywhere in a fixture becomes a date relative to the run, so a fixture does not go stale. */
export const resolveDates = value => {
  if (typeof value === 'string') {
    const rel = /^now([+-]\d+)d$/.exec(value);
    return rel ? new Date(Date.now() + Number(rel[1]) * 86400000).toISOString() : value;
  }
  if (Array.isArray(value)) return value.map(resolveDates);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, val]) => [key, resolveDates(val)]));
  return value;
};

/**
 * Fixed answers of the Supabase API for --mock: scripts/journeys/fixtures/<journey>.json first, then comum.json.
 * Each route is { method?, path, query?, body, status?, effects? } (effects: rows stored when it answers): `path` is a piece of the URL path (for example
 * "/rest/v1/profiles"), `query` an optional piece of the query string. `users` names the fake accounts and
 * `seed` gives the rows the in-memory store starts with and `defaults` the columns a stored row gets per table
 * (see mockNetwork). A string "now+7d" (or "now-1d") anywhere becomes a date relative to the run.
 */
export const loadFixtures = (dir, journey) => {
  const read = name => {
    const path = join(dir, `${name}.json`);
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
  };
  const own = read(journey);
  const common = read('comum');
  const seed = { ...common.seed };
  for (const [table, rows] of Object.entries(own.seed ?? {})) seed[table] = [...(seed[table] ?? []), ...rows];
  const defaults = { ...common.defaults, ...own.defaults };
  return resolveDates({ users: { ...common.users, ...own.users }, seed, defaults, routes: [...(own.routes ?? []), ...(common.routes ?? [])] });
};

/**
 * Network rules of --mock: the local build is served, Supabase (rest, auth, functions, storage) gets the
 * fixed answers of the journey, and every other host is refused, so a run never touches the network.
 *
 * Without a fixed answer the API behaves like a tiny in-memory PostgREST: a POST to a table stores the rows
 * (with an id and created_at) and answers them, a PATCH updates the stored rows that match its eq. filters,
 * a GET answers the stored rows that match (or an empty list), an RPC answers null. `seed` fills the store
 * first (for example the consents of an account already signed in). Returns the list of refused addresses.
 */
/** The `sub` of a bearer JWT (the fake sessions of run.mjs), or undefined for the public key. */
const subjectOf = authorization => {
  const token = /^Bearer\s+(.+)$/i.exec(authorization ?? '')?.[1] ?? '';
  try {
    return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')).sub;
  } catch {
    return undefined;
  }
};

export const mockNetwork = async (context, origin, fixtures, seed = {}) => {
  const refused = [];
  const store = new Map(Object.entries(seed).map(([table, rows]) => [table, rows.map(row => ({ ...row }))]));
  const rowsOf = table => store.get(table) ?? store.set(table, []).get(table);
  const filtersOf = url =>
    [...url.searchParams.entries()]
      .filter(([key, val]) => !['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key) && val.startsWith('eq.'))
      .map(([key, val]) => [key, val.slice(3)]);
  const matches = (row, filters) => filters.every(([key, val]) => String(row[key]) === val);
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'access-control-expose-headers': 'content-range',
  };
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin || url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
    if (!/\/(rest|auth|functions|storage)\/v1\//.test(url.pathname)) {
      refused.push(`${request.method()} ${url.origin}${url.pathname}`);
      return route.abort('blockedbyclient');
    }
    const method = request.method();
    // JOURNEYS_DEBUG=1 prints every Supabase call, to write the fixtures of a new step
    if (process.env.JOURNEYS_DEBUG) console.log(`    [api] ${method} ${url.pathname}${url.search.slice(0, 120)} ${(request.postData() ?? '').slice(0, 160)}`);
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const wantsObject = (request.headers().accept ?? '').includes('vnd.pgrst.object');
    const hit = fixtures.routes.find(
      f => (!f.method || f.method === method) && url.pathname.includes(f.path) && (!f.query || decodeURIComponent(url.search).includes(f.query)),
    );
    let status = hit?.status ?? 200;
    let body = hit?.body;
    // A fixed answer may also change the store, like the database function it stands for would
    // ("$sub" is the account of the bearer token, "$now" the time of the call)
    for (const effect of hit?.effects ?? []) {
      const sub = subjectOf(request.headers().authorization);
      const now = new Date().toISOString();
      const row = Object.fromEntries(Object.entries(effect.row).map(([key, val]) => [key, val === '$sub' ? sub : val === '$now' ? now : val]));
      rowsOf(effect.table).push(row);
    }
    const table = /\/rest\/v1\/(?!rpc\/)([\w-]+)/.exec(url.pathname)?.[1];
    if (!hit) {
      if (url.pathname.includes('/rest/v1/rpc/')) body = null;
      else if (table && method === 'POST') {
        let posted = [];
        try {
          posted = [request.postDataJSON()].flat();
        } catch {
          posted = [];
        }
        const now = new Date().toISOString();
        const defaults = fixtures.defaults?.[table] ?? {};
        // Like auth.uid() in a column default: the account of the bearer token owns the row
        const owner = { user_id: subjectOf(request.headers().authorization) };
        if (!owner.user_id) delete owner.user_id;
        const rows = posted.map(row => ({ id: globalThis.crypto.randomUUID(), created_at: now, at: now, status: 'open', ...owner, ...defaults, ...row }));
        rowsOf(table).push(...rows);
        body = rows;
        status = 201;
      } else if (table && method === 'PATCH') {
        const changes = request.postDataJSON() ?? {};
        body = rowsOf(table).filter(row => matches(row, filtersOf(url)));
        for (const row of body) Object.assign(row, changes);
      } else if (table && method === 'GET') {
        body = rowsOf(table).filter(row => matches(row, filtersOf(url)));
        if (wantsObject && body.length !== 1) {
          // .single() of nothing, as PostgREST answers it
          status = 406;
          body = { code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'JSON object requested, multiple (or no) rows returned' };
        }
      } else body = method === 'GET' ? [] : {};
    }
    // An array answered to .single() is reduced to its first row
    if (wantsObject && Array.isArray(body)) body = body[0] ?? null;
    if (status === 204) return route.fulfill({ status, headers: cors });
    return route.fulfill({ status, contentType: 'application/json', headers: { ...cors, 'content-range': '0-0/*' }, body: JSON.stringify(body ?? null) });
  });
  return refused;
};

/**
 * Measures the screen in the real DOM. Runs inside the page (page.evaluate), so it must not use anything
 * from this module. Rules (plan, section 9):
 *   - no horizontal scroll (the document wider than the viewport);
 *   - a primary button at least 48 px tall, any other tap target at least 44 x 44 px (WCAG 2.5.5 size;
 *     a link inside a sentence is exempt, as in WCAG 2.5.8);
 *   - with checkBodyText (new screens only), body text at least 16 px.
 * Hidden, disabled-by-fieldset, zero-size and off-screen elements are skipped; so is what is inside
 * an element marked data-journey-ignore.
 */
export const measureInPage = ({ checkBodyText, primaryMin, targetMin, bodyMin }) => {
  const out = { horizontalScroll: null, smallPrimary: [], smallTargets: [], smallText: [] };
  const doc = document.documentElement;
  // Not window.innerWidth: on a phone it grows with what sticks out
  const vw = document.documentElement.clientWidth;
  const scrollWidth = Math.max(doc.scrollWidth, document.body?.scrollWidth ?? 0);
  if (scrollWidth > vw + 1) {
    // Name the widest element that sticks out, so the report says where to look
    let culprit = '';
    let right = vw;
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > right + 1 && getComputedStyle(el).position !== 'fixed') {
        right = r.right;
        culprit = el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}` : '');
      }
    }
    out.horizontalScroll = { scrollWidth, viewport: vw, culprit };
  }
  const visible = el => {
    if (el.closest('[data-journey-ignore]')) return false;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    // Only what is laid out inside the page horizontally (vertically the whole page counts)
    if (r.right <= 0 || r.left >= vw) return false;
    if (el.closest('.sr-only')) return false;
    return true;
  };
  const label = el =>
    (el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent || el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('name') || el.tagName)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
  // A link that flows inside a run of text (a sentence) is exempt from the target size
  const inlineInText = el => {
    if (el.tagName !== 'A') return false;
    const display = getComputedStyle(el).display;
    if (display !== 'inline') return false;
    const parent = el.parentElement;
    if (!parent) return false;
    const text = (parent.textContent || '').replace(/\s+/g, ' ').trim();
    const own = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return text.length > own.length + 15;
  };
  // Primary: a submit button or one painted with the primary fill (the exact class, not hover: or text- variants)
  const isPrimary = el =>
    el.matches('[data-primary], button[type="submit"], input[type="submit"]') ||
    (typeof el.className === 'string' && el.className.split(/\s+/).includes('bg-primary'));
  const targets = document.querySelectorAll(
    'a[href], button, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], input:not([type="hidden"]), select, textarea, summary, label',
  );
  const seen = new Set();
  for (const el of targets) {
    if (!visible(el) || el.closest('fieldset:disabled')) continue;
    // A native checkbox or radio is measured by its label, which is the real target
    if (el.matches('input[type="checkbox"], input[type="radio"]') && (el.labels?.length || el.closest('label'))) continue;
    if (inlineInText(el)) continue;
    // A label is a target of its own only for a checkbox or a radio (the text field is measured itself)
    if (el.tagName === 'LABEL') {
      const control = el.control;
      if (!control || !control.matches('input[type="checkbox"], input[type="radio"]')) continue;
    }
    const r = el.getBoundingClientRect();
    const key = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = { what: `${el.tagName.toLowerCase()} "${label(el)}"`, width: Math.round(r.width), height: Math.round(r.height) };
    if (isPrimary(el) && el.matches('button, [role="button"], a, input[type="submit"]')) {
      if (r.height < primaryMin - 0.5) out.smallPrimary.push(entry);
    } else if (r.height < targetMin - 0.5 || r.width < targetMin - 0.5) {
      out.smallTargets.push(entry);
    }
  }
  if (checkBodyText) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const reported = new Set();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent.replace(/\s+/g, ' ').trim();
      if (text.length < 3 || !/\p{L}/u.test(text)) continue;
      const el = node.parentElement;
      if (!el || reported.has(el) || !visible(el)) continue;
      // Headings, form captions in tiny badges and the text of controls are not body text
      if (el.closest('h1, h2, h3, h4, h5, h6, button, [role="button"], nav, footer, [data-journey-ignore], svg')) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < bodyMin - 0.25) {
        reported.add(el);
        out.smallText.push({ what: `${el.tagName.toLowerCase()} "${text.slice(0, 50)}"`, size });
      }
    }
  }
  return out;
};

export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
