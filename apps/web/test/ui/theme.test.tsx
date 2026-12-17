import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ThemeToggle from '../../components/ThemeToggle';
import { DARK_PAGE_COLOR, activeTheme, applyTheme, setTheme, storedTheme } from '../../lib/theme';

const KEY = 'workeasy:theme';
const root = () => document.documentElement;
const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  await applyTheme('light');
});

describe('optional dark theme', () => {
  it('is off until the person turns it on, and ignores a value it does not know', () => {
    expect(storedTheme()).toBe('light');
    expect(activeTheme()).toBe('light');
    window.localStorage.setItem(KEY, 'sepia');
    expect(storedTheme()).toBe('light');
    window.localStorage.setItem(KEY, 'dark');
    expect(storedTheme()).toBe('dark');
  });

  it('marks the document and remembers the choice in this browser only', async () => {
    await expect(setTheme('dark')).resolves.toBe('dark');
    expect(root().dataset.theme).toBe('dark');
    expect(activeTheme()).toBe('dark');
    expect(window.localStorage.getItem(KEY)).toBe('dark');
    await expect(setTheme('light')).resolves.toBe('light');
    expect(root().dataset.theme).toBeUndefined();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it('applying a theme writes nothing: only a choice is remembered', async () => {
    const write = vi.spyOn(Storage.prototype, 'setItem');
    await applyTheme('dark');
    expect(root().dataset.theme).toBe('dark');
    await applyTheme('light');
    expect(root().dataset.theme).toBeUndefined();
    expect(write).not.toHaveBeenCalled();
  });

  it('paints the browser bar with the page colour of the theme, and gives the declared colour back', async () => {
    const declared = /<meta name="theme-color" content="(#[0-9a-f]{6})"/.exec(read('index.html'))?.[1];
    expect(declared).toBeDefined();
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = declared!;
    document.head.append(meta);
    try {
      const pending = setTheme('dark');
      // Not before the stylesheet arrives: a dark bar over a page that is still light
      expect(meta.content).toBe(declared);
      await pending;
      expect(meta.content).toBe(DARK_PAGE_COLOR);
      await setTheme('light');
      expect(meta.content).toBe(declared);
      await applyTheme('dark');
      await applyTheme('dark');
      expect(meta.content).toBe(DARK_PAGE_COLOR);
      await applyTheme('light');
      expect(meta.content).toBe(declared);
      // Turned off while the stylesheet was on its way: the bar stays light
      const late = applyTheme('dark');
      await applyTheme('light');
      await late;
      expect(meta.content).toBe(declared);
    } finally {
      meta.remove();
    }
  });

  it('a page without the tag changes theme all the same', async () => {
    expect(document.querySelector('meta[name="theme-color"]')).toBeNull();
    await expect(setTheme('dark')).resolves.toBe('dark');
    expect(root().dataset.theme).toBe('dark');
  });

  it('the app applies the stored choice when it starts', () => {
    expect(read('index.tsx')).toMatch(/^void applyTheme\(storedTheme\(\)\);$/m);
  });

  it('still works when the storage refuses to be read or written', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    expect(storedTheme()).toBe('light');
    await expect(setTheme('dark')).resolves.toBe('dark');
    expect(root().dataset.theme).toBe('dark');
  });

  it('offers one labelled button that says whether the theme is on', async () => {
    render(<ThemeToggle />);
    const button = screen.getByRole('button', { name: 'Tema escuro (experimental)' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'));
    expect(root().dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(KEY)).toBe('dark');
    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'false'));
    expect(root().dataset.theme).toBeUndefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the theme the page has, also when it was turned on before the button existed', async () => {
    await applyTheme('dark');
    render(<ThemeToggle />);
    expect(screen.getByRole('button', { name: 'Tema escuro (experimental)' })).toHaveAttribute('aria-pressed', 'true');
  });
});

// A small reader for the stylesheet: nested blocks of `prelude { ... }` and declarations, nothing else is used there.
type Node = { prelude: string; nodes: Node[]; decls: Array<[string, string]>; parents: string[] };
const parse = (source: string): Node[] => {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  let at = 0;
  const block = (parents: string[]): { nodes: Node[]; decls: Array<[string, string]> } => {
    const nodes: Node[] = [];
    const decls: Array<[string, string]> = [];
    let text = '';
    while (at < css.length) {
      const char = css[at++];
      if (char === '{') {
        const prelude = text.trim().replace(/\s+/g, ' ');
        text = '';
        nodes.push({ prelude, parents, ...block([...parents, prelude]) });
      } else if (char === '}') {
        break;
      } else if (char === ';') {
        const [name, ...value] = text.split(':');
        decls.push([name.trim(), value.join(':').trim()]);
        text = '';
      } else {
        text += char;
      }
    }
    return { nodes, decls };
  };
  return block([]).nodes;
};
const flat = (nodes: Node[]): Node[] => nodes.flatMap(node => [node, ...flat(node.nodes)]);
/** `:is(a, b)` or a plain list -> its parts, split at the top-level commas. */
const parts = (list: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let text = '';
  for (const char of list) {
    if (char === '(' || char === '[') depth++;
    if (char === ')' || char === ']') depth--;
    if (char === ',' && depth === 0) { out.push(text.trim()); text = ''; } else text += char;
  }
  return [...out, text.trim()].filter(Boolean);
};
const inside = (selector: string): string[] => parts(selector.slice(selector.indexOf(':is(') + 4, selector.lastIndexOf(')')));
const unescape = (selector: string) => selector.replace(/^\./, '').replace(/\\/g, '');

describe('the dark stylesheet', () => {
  const tree = parse(read('theme-dark.css'));
  const rules = flat(tree).filter(node => !node.prelude.startsWith('@'));
  const defaults = Object.fromEntries(
    [...read('node_modules/tailwindcss/theme.css').matchAll(/^\s*(--color-[a-z]+-\d+):\s*([^;]+);/gm)].map(match => [match[1], match[2]]));
  const palette = (node: Node | undefined) => Object.fromEntries((node?.decls ?? []).filter(([name]) => /^--color-[a-z]+-\d+$/.test(name)));
  const page = rules.find(rule => rule.prelude === "[data-theme='dark']");
  const changed = palette(page);
  const areas = rules.filter(rule => rule.prelude.includes('.ride-entry'));
  const areaClasses = (rule: Node) => inside(rule.prelude).map(unescape);
  const tokenRules = rules.filter(rule => rule.prelude.includes('[class~='));
  const tokensOf = (rule: Node) => [...rule.prelude.matchAll(/\[class~='([^']+)'\]/g)].map(match => match[1]);
  const surfaces = new Set(tokenRules.filter(rule => rule.decls.some(([name, value]) => name === '--color-white' && value.includes('--we-surface'))).flatMap(tokensOf));
  const restored = new Map(tokenRules.filter(rule => !rule.decls.some(([name]) => name === '--color-white'))
    .flatMap(rule => tokensOf(rule).map(token => [token, rule.decls] as const)));
  const textRules = rules.filter(rule => rule.parents.includes('@layer utilities'));

  it('gives the document the page colour the browser bar is painted with', () => {
    expect(page?.decls).toContainEqual(['background-color', DARK_PAGE_COLOR]);
  });

  it('changes nothing while the theme is off, and nothing on paper', () => {
    expect(rules.length).toBeGreaterThan(20);
    for (const rule of rules) {
      for (const selector of parts(rule.prelude)) {
        expect(selector.startsWith("[data-theme='dark']") || selector.startsWith(":where([data-theme='dark'])"), selector).toBe(true);
      }
      expect(rule.parents, rule.prelude).toContain('@media screen');
    }
    expect(tree.map(node => node.prelude)).toEqual(['@media screen', '@layer base', '@layer utilities']);
  });

  it('declares colours only where a variant of a screen cannot lose to them', () => {
    // Unlayered rules beat every Tailwind utility, so outside the page itself they may only set custom properties
    for (const rule of rules.filter(candidate => candidate.parents.length === 1 && candidate !== page)) {
      expect(rule.decls.filter(([name]) => !name.startsWith('--')), rule.prelude).toEqual([]);
    }
    // In the utilities layer a rule has the weight Tailwind gives the same utility: `:where()` around the theme
    for (const rule of textRules) {
      expect(rule.prelude.startsWith(":where([data-theme='dark']) "), rule.prelude).toBe(true);
      expect(rule.decls.map(([name]) => name)).toEqual(['color']);
      expect(rule.prelude.includes(':hover')).toBe(rule.parents.includes('@media (hover: hover)'));
    }
  });

  it('gives the areas with colours of their own every default back, and the light text colour', () => {
    expect(Object.keys(changed).length).toBeGreaterThan(40);
    expect(areas).toHaveLength(2);
    const [values, inherited] = areas;
    expect(areaClasses(inherited)).toEqual(areaClasses(values));
    expect(Object.keys(palette(values)).sort()).toEqual(Object.keys(changed).sort());
    for (const [name, value] of Object.entries(palette(values))) expect(`${name}: ${value}`).toBe(`${name}: ${defaults[name]}`);
    expect(inherited.parents).toContain('@layer base');
    expect(Object.fromEntries(inherited.decls)).toEqual({ color: 'var(--color-gray-800)', 'color-scheme': 'light' });
    // Every lighter text colour is switched off there, so the utility falls back to the light one
    const lighter = (page?.decls ?? []).map(([name]) => name).filter(name => name.startsWith('--we-text-'));
    expect(lighter.length).toBeGreaterThan(3);
    for (const name of lighter) expect(Object.fromEntries(values.decls)[name]).toBe('initial');
    for (const rule of textRules) expect(rule.decls[0][1]).toMatch(/^var\((--we-text-[a-z]+), var\(--color-[a-z0-9-]+\)\)$/);
  });

  it('restores a default only with the value Tailwind ships', () => {
    for (const [token, decls] of restored) {
      for (const [name, value] of decls) expect(`${token} ${name}: ${value}`).toBe(`${token} ${name}: ${defaults[name]}`);
    }
  });

  // The class names the screens use, read from the source: a new one that needs a rule fails here
  const sources = (dir: string): string[] => readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? sources(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);
  const used = new Set<string>();
  for (const file of ['pages', 'components', 'lib', 'contexts'].flatMap(sources)) {
    for (const match of read(file).matchAll(/(?<![\w/-])((?:[a-z-]+:)*)(bg|text)-(white|black|primary-strong|primary|secondary|[a-z]+-\d{2,3})(\/\d+)?(?![\w-])/g)) used.add(match[0]);
  }
  const split = (token: string) => {
    const [, variants, utility, colour] = /^((?:[a-z-]+:)*)(bg|text)-([a-z-]+?(?:-\d+)?)(?:\/\d+)?$/.exec(token) ?? [];
    return { variants, utility, colour, step: Number(/-(\d+)$/.exec(colour ?? '')?.[1] ?? NaN), neutral: /^(gray|slate)-/.test(colour ?? '') };
  };

  it('covers every white background the screens use, or names it as one that stays white', () => {
    // Translucent white over a coloured or dark background: a highlight, not a surface
    const staysWhite = ['bg-white/10', 'bg-white/20'];
    const white = [...used].filter(token => /(^|:)bg-white(\/\d+)?$/.test(token)).sort();
    expect(white.length).toBeGreaterThan(4);
    expect(white.filter(token => !surfaces.has(token) && !staysWhite.includes(token))).toEqual([]);
    expect(staysWhite.filter(token => surfaces.has(token))).toEqual([]);
    expect(staysWhite.filter(token => !used.has(token))).toEqual([]);
  });

  it('covers every swapped step that a screen uses in the other role', () => {
    const areaList = areaClasses(areas[0]);
    // Used only inside the teleconsultation room, which is an area
    const insideAnArea = ['hover:bg-gray-700'];
    const missing: string[] = [];
    for (const token of used) {
      const { utility, colour, step, neutral } = split(token);
      if (!colour || !(`--color-${colour}` in changed)) continue;
      const solid = utility === 'bg' && step >= 600;
      const pale = utility === 'text' && step <= 300 && !neutral;
      if (solid && neutral && !areaList.includes(token) && !insideAnArea.includes(token)) missing.push(token);
      if ((solid && !neutral) || pale) {
        if (!restored.get(token)?.some(([name]) => name === `--color-${colour}`)) missing.push(token);
      }
    }
    expect(missing.sort()).toEqual([]);
    expect(insideAnArea.filter(token => !used.has(token))).toEqual([]);
  });

  it('names no surface or restored class that the screens stopped using', () => {
    // Only the rules written per class token ([class~=...]): the area list and the text rules are not checked here
    const named = [...surfaces, ...restored.keys()];
    expect(named.length).toBeGreaterThan(10);
    expect(named.filter(token => !used.has(token))).toEqual([]);
  });

  it('lightens every variant the screens use of the text colours it lightens', () => {
    const selectors = textRules.map(rule => rule.prelude.replace(/\\/g, ''));
    const plain = selectors.filter(selector => /^:where\(\[data-theme='dark'\]\) \.[a-z0-9-]+$/.test(selector)).map(selector => selector.split(' .')[1]);
    expect(plain).toContain('text-primary');
    const shape: Record<string, (name: string) => string> = {
      'hover:': name => `:where([data-theme='dark']) .hover:${name}:hover`,
      'focus:': name => `:where([data-theme='dark']) .focus:${name}:focus`,
      'group-hover:': name => `:where([data-theme='dark']) :is(:where(.group):hover .group-hover:${name})`,
    };
    const missing: string[] = [];
    for (const token of used) {
      const { variants, utility, colour } = split(token);
      const name = `${utility}-${colour}`;
      if (!variants || !plain.includes(name)) continue;
      if (!selectors.includes(shape[variants]?.(name) ?? '')) missing.push(token);
    }
    expect(missing.sort()).toEqual([]);
  });

  it('is asked for on demand: neither index.html nor the app stylesheet pulls it in', () => {
    expect(read('index.html')).not.toContain('theme-dark');
    expect(read('index.css')).not.toContain('theme-dark');
    expect(read('lib/theme.ts')).toContain("import('../theme-dark.css')");
    expect(read('index.tsx')).not.toMatch(/import\s+['"]\.\/theme-dark\.css['"]/);
  });
});
