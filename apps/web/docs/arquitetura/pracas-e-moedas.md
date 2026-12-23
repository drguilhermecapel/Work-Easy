# Praças, moedas e requisitos de cadastro

Pacote FD-08 (DD221). O banco e as páginas públicas sabem em que praça estão. **Só São Paulo existe e só São Paulo atende.** Nenhuma função mudou de assinatura.

## O que há

| Peça | Papel |
|---|---|
| `public.markets` | País, cidade, idioma, moeda, casas decimais, fuso e situação (`planejada` ou `ativa`). O público lê só as ativas; ninguém escreve pela tela |
| `private.ride_markets` | Continua com a configuração de corrida, por ambiente. O código precisa existir em `public.markets` |
| `market_id` | Em `requests`, `providers`, `proposals`, `bookings`, `payments` e `quotes`, com padrão `sao-paulo` |
| `currency` | Nas quatro que guardam valor: `proposals`, `bookings`, `payments` e `quotes`, com padrão `BRL` |
| `private.guard_market()` | Registro só nasce em praça ativa, na moeda dela, e não troca de praça nem de moeda. Vale para todos, porque algumas tabelas recebem gravação direta da pessoa |
| `private.market_timezone(praça)` e `private.market_date(instante, praça)` | Fuso e dia da praça, para regra nova. `private.sp_date` e as regras antigas ficam como estão |
| `public.registration_requirements` | O que o cadastro pede, por país e papel. Descreve; quem decide continua sendo o servidor |
| `catalog/market.mjs` | Valores da praça no site: aplicativo, textos públicos e páginas geradas leem daqui |
| `services/market.ts` | Lê a linha da praça e alimenta `currentMarket()`. Sem resposta, ficam os valores do site |

Migração nova não escreve fuso literal: `test/web/market.test.ts` recusa.

## Requisitos de cadastro

No Brasil, `registration_requirements` traz só o que é pedido a todos: 7 itens de quem presta serviço e 14 de quem dirige. O que varia por ocupação continua em `occupation_policies.verification`, gerado de `catalog/policies.json`. Copiar para cá criaria duas listas para manter. A coluna `occupation_slug` serve a um país que precise de exceção.

Mudar uma linha aqui **não** muda o que a tela pede nem o que o servidor confere. A tela que ler esta tabela precisa mudar junto com a conferência.

## Páginas públicas de outra cidade

| Caso | Regra |
|---|---|
| São Paulo | Endereços de hoje, sem cidade: `/servicos/:slug/:bairro` |
| Outra cidade | `/servicos/:slug/:cidade/:bairro`. O código da cidade nunca pode ser igual ao de um bairro de São Paulo |
| `lang` do HTML e `og:locale` | Vêm do idioma da praça |
| `hreflang` | Só quando houver um segundo idioma publicado. Outra cidade no mesmo idioma não leva |

## Textos legais de outro país

`legalDocsFor(país)` em `config/legal.ts` devolve os textos do país. Os brasileiros ficam em `content/legal/`; os de outro país, em `content/legal/<país>/`, com aprovação de advogado local. País sem texto fica sem texto: os brasileiros nunca aparecem no lugar.

## O que falta para abrir uma segunda praça

Trocar a situação para `ativa` **não basta** e não deve ser feito antes desta lista:

1. As funções de pedido, proposta, atendimento e cobrança gravam o padrão, São Paulo. Cada uma precisa levar a praça do registro de origem.
2. Bairros, busca e avisos filtram por cidade ou zona, não por praça.
3. `private.sp_date` e as telas que usam `APP_TIME_ZONE` contam o dia de São Paulo.
4. O provedor de pagamento é escolhido por praça e só conhece `sao-paulo`.
5. O número de emergência e os textos legais são do país do site publicado.
6. Os portões de expansão da seção 5 do plano.

Pôr São Paulo como `planejada` fecha a praça inteira: nenhum pedido, proposta, atendimento, orçamento, cadastro ou cobrança nova entra.
