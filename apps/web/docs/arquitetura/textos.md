# Textos de tela

Convenção do plano de 21/12/2026 (pacote FD-04). Vale para toda tela nova e para toda tela antiga que for reescrita.

## Regras

1. **Um módulo por tela:** `copy/<área>/<tela>.ts`, com um objeto `as const`. A tela e o teste importam o mesmo módulo, então mudar uma frase não quebra teste.
2. **Frase inteira no módulo.** Nada de montar frase juntando pedaços na tela. Quando um link ou um valor fica no meio da frase, os pedaços ficam juntos no módulo, na ordem de leitura, com um comentário (exemplo: `termsBefore`, `termsLink`, `termsMiddle` em `copy/conta/entrar.ts`).
3. **Sem data nem valor formatado dentro do texto.** Use `formatMoney` e as funções de `lib/timezone.ts` na tela.
4. **Plural por `copy/plural.ts`** (`Intl.PluralRules`), nunca "pedido(s)".
5. **Chave estável.** A chave vira chave de catálogo quando houver outro idioma.
6. **Um nome por coisa:** `copy/glossario.ts` (pedido, proposta, atendimento, profissional, corrida, motorista, pagamento, aviso). Estados do banco viram palavras por `copy/status.ts`.
7. **Linguagem simples:** nenhuma palavra de `copy/termos-proibidos.ts` e até 20 palavras por frase. `test/copy-guard.test.ts` confere. Promessas que o produto não cumpre seguem barradas por `test/claims-guard.test.ts`, que também lê `copy/`.

## Erros

- As frases ficam em `copy/comum/erros.ts` (`ERROR_MESSAGES`, reexportado por `lib/errors.ts`): o que aconteceu e o que fazer.
- Cada código que uma pessoa pode encontrar tem uma ação em `ERROR_ACTIONS` (`lib/errors.ts`): `retry`, `signin`, `back`, `wait` ou `human`. O tipo exige a ação; código novo sem ação não compila.
- Códigos só de operador (`OPERATOR_ERROR_CODES`) e de produtos tirados do menu pelo plano (`HIDDEN_PRODUCT_ERROR_CODES`) ficam isentos por enquanto e oferecem falar com uma pessoa.
- `<ErrorAlert error={e} withAction onRetry={...} />` mostra um botão: tentar de novo (só com `onRetry`), entrar, voltar ou falar com uma pessoa pelo WhatsApp (só com `VITE_CONCIERGE_WHATSAPP`). Esperar não tem botão. Sem `withAction`, o alerta fica como antes.

## Lint e catraca

- O ESLint recusa texto solto em JSX e literal em `aria-label`, `placeholder`, `title` e `alt` nos arquivos `.tsx`.
- `eslint.legacy-text.json` lista as telas anteriores à convenção (266 em 21/12/2026). `test/legacy-text-ratchet.test.ts` só deixa a lista diminuir: ao migrar uma tela, tire-a da lista e baixe o número no mesmo PR.
- Telas já migradas: `pages/conta/Entrar.tsx` e `components/ErrorAlert.tsx`. As demais migram com a frente dona de cada tela.

## Outro idioma, depois

Não há biblioteca de tradução agora (plano, seção 10). Quando houver outro idioma, cada módulo `copy/<área>/<tela>.ts` vira um catálogo por idioma com as mesmas chaves, e a troca para uma biblioteca de mensagens compilada (por exemplo, Paraglide) acontece módulo a módulo, sem mexer nas telas.
