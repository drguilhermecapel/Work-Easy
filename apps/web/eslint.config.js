import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { readFileSync } from 'node:fs';

// Screens written before the text convention (docs/arquitetura/textos.md). The list only shrinks
// (test/legacy-text-ratchet.test.ts): a new screen keeps its words in copy/<área>/<tela>.ts.
const legacyText = JSON.parse(readFileSync(new URL('./eslint.legacy-text.json', import.meta.url), 'utf8'));
const LETTER = '/[A-Za-zÀ-ÿ]/';

export default tseslint.config(
  // supabase/functions is Deno code, checked with `deno check` and `deno lint`
  { ignores: ['dist', 'node_modules', 'android', 'ios', 'src-tauri', 'coverage', 'supabase/functions'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // Words on screen come from copy/ (plan FD-04): no loose text in JSX nor in aria-label, placeholder, title or alt
    files: ['**/*.tsx'],
    ignores: ['test/**', ...legacyText.files],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: `JSXText[value=${LETTER}]`, message: 'Texto de tela vem de copy/<área>/<tela>.ts (docs/arquitetura/textos.md).' },
        {
          selector: `JSXAttribute[name.name=/^(aria-label|placeholder|title|alt)$/] > Literal[value=${LETTER}]`,
          message: 'Texto de tela vem de copy/<área>/<tela>.ts (docs/arquitetura/textos.md).',
        },
      ],
    },
  },
  {
    files: ['*.config.{js,ts}', 'test/**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
);
