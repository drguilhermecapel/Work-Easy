// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_PALAVRAS_POR_FRASE, TERMOS_PROIBIDOS } from '../copy/termos-proibidos';
import { ERROR_MESSAGES, HIDDEN_PRODUCT_ERROR_CODES, OPERATOR_ERROR_CODES } from '../copy/comum/erros';
import { GLOSSARIO } from '../copy/glossario';
import { plural } from '../copy/plural';

// Plain language in every text of copy/ (plan FD-04, docs/arquitetura/textos.md): no word from the forbidden list and no
// sentence longer than 20 words. Promises the product cannot keep are caught by test/claims-guard.test.ts, which also
// reads copy/. Error sentences are checked from ERROR_MESSAGES, without the codes only operators or hidden products see.

const ROOT = process.cwd();
const COPY = join(ROOT, 'copy');
const ERRORS_FILE = join(COPY, 'comum', 'erros.ts');
const FINANCIAL_DISCLOSURE_FILE = join(COPY, 'comum', 'servicos-financeiros.ts');

const normalize = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : name.endsWith('.ts') ? [path] : [];
  });

/** String literals of a source file ('…', "…" and template parts), comments removed. */
const literals = (source: string): string[] => {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [...code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map(m => m[1] ?? m[2] ?? m[3] ?? '');
};

const sentences = (text: string): string[] => text.split(/(?<=[.!?:;])\s+/).filter(s => /\p{L}/u.test(s));
const wordCount = (sentence: string): number => sentence.split(/\s+/).filter(Boolean).length;

const problems = (text: string, financialDisclosure = false): string[] => {
  const found: string[] = [];
  const plain = normalize(text);
  for (const [termo, padrao] of TERMOS_PROIBIDOS) {
    if (financialDisclosure && termo === 'Asaas') continue;
    if (padrao.test(plain)) found.push(`termo proibido "${termo}"`);
  }
  for (const sentence of sentences(text)) {
    if (wordCount(sentence) > MAX_PALAVRAS_POR_FRASE) found.push(`frase com ${wordCount(sentence)} palavras: "${sentence}"`);
  }
  return found;
};

describe('copy guard', () => {
  it('finds the problems it is meant to find', () => {
    expect(problems('Confira a conciliação no PSP.')).toHaveLength(2);
    expect(problems('Uma frase curta e clara.')).toEqual([]);
    expect(problems('Asaas')).toHaveLength(1);
    expect(problems('Asaas', true)).toEqual([]);
    expect(problems('Asaas e PSP', true)).toHaveLength(1);
    expect(problems(Array(21).fill('palavra').join(' ') + '.')).toHaveLength(1);
  });

  it('keeps every text module in copy/ in plain language', () => {
    const report = files(COPY)
      .filter(file => file !== ERRORS_FILE && !file.endsWith('termos-proibidos.ts') && !file.endsWith('glossario.ts'))
      .flatMap(file => literals(readFileSync(file, 'utf8')).flatMap(text => problems(text, file === FINANCIAL_DISCLOSURE_FILE).map(p => `${relative(ROOT, file)}: ${p}`)));
    expect(report).toEqual([]);
  });

  it('keeps every error a person can meet in plain language', () => {
    const exempt = new Set<string>([...OPERATOR_ERROR_CODES, ...HIDDEN_PRODUCT_ERROR_CODES]);
    const report = Object.entries(ERROR_MESSAGES)
      .filter(([code]) => !exempt.has(code))
      .flatMap(([code, text]) => problems(text).map(p => `${code}: ${p}`));
    expect(report).toEqual([]);
  });

  it('gives each thing one name in the glossary', () => {
    const names = Object.values(GLOSSARIO).map(entry => entry.nome);
    expect(new Set(names).size).toBe(names.length);
    const avoided = Object.values(GLOSSARIO).flatMap(entry => entry.evitar as readonly string[]);
    expect(avoided.filter(word => names.includes(word as (typeof names)[number]))).toEqual([]);
  });

  it('writes plurals by the rules of pt-BR', () => {
    const forms = { one: '# pedido', other: '# pedidos' };
    expect([0, 1, 2].map(n => plural(n, forms))).toEqual(['0 pedidos', '1 pedido', '2 pedidos']);
  });
});
