// Plural by the language's own rules (Intl.PluralRules), so no screen writes "1 pedidos" or builds "pedido(s)".

export interface PluralForms {
  /** Optional: "nenhum pedido". Without it, zero uses `other` ("0 pedidos"), as people write in Brazil. */
  zero?: string;
  one: string;
  other: string;
}

const rules = new Intl.PluralRules('pt-BR');

/** The form for `count`: plural(1, { one: '1 pedido', other: '# pedidos' }) → '1 pedido'; '#' becomes the number. */
// CLDR puts 0 in the "one" form for Portuguese; Brazilian usage says "0 pedidos", so zero is handled first.
export const plural = (count: number, forms: PluralForms): string => {
  if (count === 0) return (forms.zero ?? forms.other).replace('#', '0');
  return (rules.select(count) === 'one' ? forms.one : forms.other).replace('#', String(count));
};
