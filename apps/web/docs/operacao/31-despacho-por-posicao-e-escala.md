# Despacho por posição e escala (O31, planos DM-01 e DM-14)

Este documento diz como o banco guarda a posição dos motoristas, como ligar o despacho por posição e quando trocar a conta de distância pelo PostGIS. O teste de carga completo entra aqui com o DM-14.

## 1. O que existe hoje

| Peça | O que faz |
|---|---|
| `private.ride_driver_positions` | Última posição de cada motorista online, uma linha por motorista. Some na hora em que ele fica offline e, sem contato, depois de 1 hora. Nenhum papel do aplicativo lê a tabela |
| `private.ride_market_dispatch` | Modo de despacho de cada praça: `areas` (o de hoje) ou `proximity`. Praça sem linha fica em `areas` |
| `private.ride_point_area` | Área que contém um ponto |
| `private.ride_nearby_drivers` | Motoristas mais próximos que podem ser chamados: online, aprovados, com contato recente e fora de corrida |
| `private.ride_route_progress` | Onde o carro está na rota: desvio, trecho feito e total, em metros |

Quem grava a posição é o DM-02 (seção 5). Quem usa a proximidade é o DM-03 (seção 6).

## 2. Números de partida

| Regra | Valor | Origem |
|---|---|---|
| Ofertas por vez | 1 | Plano, decisão 7 |
| Duração da oferta | 20 s | Plano, decisão 7 |
| Motoristas chamados em sequência | 6, até 8 com recusa rápida | Plano, decisão 7 |
| Raio | 4 km | Plano, decisão 7 |
| Sem contato, fica fora | 45 s | Plano, seção 6.5 |
| Fim da busca | 120 s | Plano, decisão 7 |
| Linha reta para rua | 1,40 vez | Hipótese, a medir no ensaio |
| Velocidade sem roteador | 18 km/h | Hipótese, a medir no ensaio |

## 3. Como ligar

- **Simulação:** um administrador usa `admin_set_market_dispatch`. A posição fictícia para teste vem de `admin_seed_ride_position`.
- **Rede real:** um administrador só consegue voltar para `areas`. Ligar `proximity` exige duas pessoas (DD132):
  1. Em `/admin/corridas/liberacao`, abra "Sinais da corrida" e confira se "Posição do motorista" está ligada.
  2. Abra "Despacho por posição", preencha evidência e validade e envie a proposta.
  3. Outro administrador financeiro aprova em "Propostas e decisões".
- **Desligar:** um administrador, na mesma tela, com motivo. Vale na hora. No fim da validade, desliga sozinho; o aviso por e-mail sai 30 e 7 dias antes.

## 4. Quando trocar para PostGIS

Basta **um** destes sinais:

1. mais de 300 motoristas online na mesma praça;
2. busca de vizinhos com p95 acima de 50 ms, medida no banco;
3. segunda praça com corrida.

**Medida de 22/12/2026,** em um PostgreSQL 16 de desenvolvimento, com posições sorteadas em cerca de 11 km por 10 km e 200 buscas:

| Motoristas online | p50 | p95 |
|---|---|---|
| 300 | 4,6 ms | 5,6 ms |
| 3.000 | 36,3 ms | 43,0 ms |

O servidor contratado pode ser mais lento, e a medida não inclui gravações ao mesmo tempo. Com carga (seção 9), a busca passa de 50 ms entre 500 e 2.000 motoristas: o sinal de 300 motoristas chega antes, com folga.

**O que muda na troca:** só o interior das três funções e a coluna de posição. O teste `test/mobilidade/dispatch-distance-guard.test.ts` recusa conta de distância em qualquer migração posterior.

## 5. Presença do motorista (DM-02)

| Situação | O que acontece |
|---|---|
| Livre | Um contato a cada 12 s |
| A caminho ou em corrida | Um contato a cada 5 s; uma amostra da corrida a cada 15 s |
| Sem GPS (garagem) | A presença continua; a posição não é atualizada, e depois de 45 s a busca por proximidade não o encontra |
| Fora da área atendida | A posição é apagada; a presença continua |
| 45 s sem contato | Fora da busca por proximidade (vale quando a praça estiver em `proximity`, DM-03) |
| 180 s sem contato e sem corrida | Offline. A tarefa `workeasy-driver-presence` roda a cada 30 s |
| Fim do turno e sem corrida | Offline, com aviso na tela |

Conferir a cadência de um motorista de teste no ensaio, durante a prova da seção 7 do [ambiente de ensaio](32-ambiente-de-ensaio.md): `select now() - seen_at, now() - observed_at from private.ride_driver_positions`.

## 6. Como a busca funciona (DM-03)

| Passo | Regra |
|---|---|
| Quando vale | Corrida para agora, primeiro trecho, trajeto medido, praça em `proximity`. Agendada, continuação e praça sem linha seguem por área |
| Quem recebe | Quem chega antes pela rua (seção 8), ou o mais próximo em linha reta sem essa resposta. Precisa poder ir: contato de até 45 s, dentro do turno, sem serviço, plantão ou corrida no horário |
| Oferta | Uma por vez, de 20 s. Cada motorista tem no máximo uma aberta, somando todas as buscas |
| Próximo | Recusou: na hora. Não respondeu: em até 5 s depois do prazo |
| Ninguém por perto | Procura de novo a cada 5 s |
| Limite | 6 motoristas, até 8 se houver recusa. Depois disso o passageiro lê que não há motorista |
| Fim | 120 s. O servidor cancela o pedido, com a tela aberta ou não |
| Preço | A mesma posição decide se a opção aparece disponível e em quantos minutos |

**Tarefas:** `workeasy-offer-expiry-fast` roda a cada 5 s e não faz nada sem praça em `proximity`. `workeasy-cron-history` apaga todo dia o histórico do agendador com mais de 3 dias (30 dias, se a execução falhou). A tarefa de 1 minuto continua e cobre a rápida se ela parar.

**Se uma busca não anda:** `select * from private.ride_dispatch_rounds where leg_id = '...'` mostra o estado e a próxima procura; `private.ride_driver_offers` mostra quem foi chamado. Um erro em uma corrida não para as outras e aparece no log do Postgres como `recover_proximity_dispatch`.

**Provas:** `supabase/tests/database/243_ride_proximity_dispatch.test.sql` e as 10 disputas de `scripts/test-ride-proximity-races.mjs`.

## 7. Previsão de chegada (DM-08)

| Passo | Regra |
|---|---|
| Rota até o embarque | Pedida quando o motorista parte; no máximo 1 pedido a cada 30 s; para depois de 3 sem resposta |
| Rota da viagem | A mesma do preço; outra só se o carro sair dela ou o destino mudar |
| A cada posição | O que falta da rota, vezes o fator da faixa do dia |
| Sem rota | Linha reta, fator de rua e velocidade da praça |
| Fator | Mediana de real sobre previsto em 28 dias, entre 0,7 e 2,0; recalculado todo dia |
| Preço | Usa o fator da viagem só com 20 viagens ou mais na faixa |
| Guarda | A rota some no fim da fase; o previsto e o real, sem lugar, ficam 90 dias |

**Medir o erro** (meta: mediana de até 2 min até o embarque), só leitura:

```sql
select phase, kind, count(*) as corridas,
  percentile_cont(0.5) within group (order by abs(actual_seconds - shown_seconds)) / 60 as erro_mediano_min
from private.ride_eta_samples group by phase, kind;
```

**Ver o fator:** `select * from private.ride_eta_calibration`. A coluna `slot` é a hora em que a faixa começa (0, 6, 10, 16 ou 20); no fim de semana, soma 24.

**Só linha reta nas amostras (`kind = 'line'`):** o roteador não respondeu. Confira a chave do roteador, a credencial de `ride-live-route` (mesma publicação de `ride-alerts`, opção `configure_ride_cron`) e o registro da função.

## 8. Ordem pelo tempo de rota e uso dos provedores (DM-07)

| Passo | Regra |
|---|---|
| Quando pergunta | Uma vez por pedido, junto com a medição do trajeto; repetir o pedido em menos de 20 s não pergunta de novo |
| Quem entra | Os 8 mais próximos em linha reta |
| Quanto vale | 60 s, e só para quem andou menos de 300 m desde a pergunta |
| Sem resposta em 2 s | Tenta o roteador de reserva; depois, linha reta |
| Sem caminho por rua | Chamado por último |

**Ofertas com tempo de rota** (meta: mais de 95%), só leitura:

```sql
select round(100.0 * count(*) filter (where by_road) / nullif(count(*), 0), 1) as por_rua
from private.ride_driver_offers where by_road is not null and offered_at > now() - interval '7 days';
```

A pergunta vale 60 s. Numa busca longa, as últimas ofertas saem por linha reta e baixam esse número.

**Uso por provedor e por dia:** `select * from private.ride_provider_usage order by day desc, provider, kind`.

| Provedor | Consulta | Limite grátis por dia, visto em 23/12/2026 |
|---|---|---|
| openrouteservice | Rota (`route`) | 2.000, até 40 por minuto |
| openrouteservice | Ordem dos motoristas (`matrix`) | 500, até 40 por minuto |
| Geoapify | Endereço (`geocode`) | 3.000 créditos; a conta supõe 1 por busca |

O limite de 500 é o primeiro a chegar: cerca de 500 pedidos de corrida por dia. Depois dele, a ordem vem do OSRM, se existir, ou da linha reta. Os limites estão escritos em `private.ops_daily_counts`; se o plano mudar, troque lá em migração nova.

## 9. Teste de carga (DM-14)

**Como repetir:** `npm run test:ride-load -- --scenario medio --seconds 60`, com `PGHOST`, `PGPORT` e `PGUSER` de um banco local. Ele usa um clone descartável, com pessoas fictícias, e recusa banco hospedado ou em modo real.

**Resultado de 23/12/2026,** 45 segundos por cenário, PostgreSQL 16 local, 4 núcleos divididos com o gerador de carga. Tempos em p95:

| Medida | 50 motoristas, 10 pedidos/min | 500 e 100 | 2.000 e 400 | Meta |
|---|---|---|---|---|
| Contato do motorista | 6,5 ms | 1,7 ms | 7,9 ms | 300 ms |
| Contato durante a corrida | 9,3 ms | 4,1 ms | 15 ms | 300 ms |
| Preço e pedido, no banco | 198 ms | 267 ms | 1.447 ms | sem meta |
| Do pedido à primeira oferta | 51 ms | 48 ms | 237 ms | 2 s |
| Tela do passageiro | 6,9 ms | 2,6 ms | 8 ms | sem meta |
| Busca de motoristas | 2,2 ms | 9,9 ms | 212 ms | 50 ms (seção 4) |
| Pedidos com oferta | 8 de 8 | 77 de 77 | 276 de 276 | todos |
| Erros | 0 | 0 | 0 | 0 |

**O que isto prova:** o desenho aguenta uma zona com 500 motoristas com folga. Com 2.000, nada falha, mas o preço passa de 1 segundo. É quando a troca da seção 4 já deve ter sido feita.

**O que não prova:**

- a capacidade do servidor contratado, que é menor e tem rede no caminho. A meta da ficha é no projeto de ensaio e espera a sua autorização para uma janela de carga;
- o tempo do aceite até a tela do passageiro: o serviço de mensagens é imitado no teste;
- o cenário pequeno tem só 8 pedidos: serve para ver se funciona, não para comparar tempos.

**Cuidado ao trocar de servidor:** o JIT do PostgreSQL precisa ficar desligado. Ligado, o preço levou mais de 40 segundos no teste. No servidor atual ele não existe (conferido em 23/12/2026), e o teste usa a mesma configuração.

## 10. Uso e custo por corrida (DM-14)

**Estimativa pelo desenho, não medida.** Supõe 25 minutos do aceite ao fim, um contato a cada 5 segundos e um passageiro com a tela aberta.

| Item | Por corrida | Limite grátis | Corridas até o limite |
|---|---|---|---|
| Mensagens ao vivo (1 enviada e 1 recebida) | cerca de 600 | 2 milhões por mês | cerca de 3.300 por mês |
| Consulta de ordem dos motoristas | 1 | 500 por dia | cerca de 500 por dia |
| Consulta de rota | 1 a 3 | 2.000 por dia | cerca de 660 a 2.000 por dia |
| Busca de endereço | 2 ou mais | 3.000 por dia | até 1.500 por dia |

Dentro dos limites, o custo de infraestrutura por corrida é zero. No plano pago, o excedente custa US$ 2,50 por milhão de mensagens: cerca de US$ 0,0015 por corrida. A tarifa do Pix (cerca de R$ 1,99, a confirmar na conta) pesa muito mais.

Um link de viagem aberto por outra pessoa não soma mensagens se ela só consulta. Avisos no aparelho ficam fora: o envio pelo Firebase não é cobrado.

**Fontes dos limites, lidas em 23/12/2026:** [cobrança do Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase) e [preço do tempo real](https://supabase.com/docs/guides/realtime/pricing).

**Onde ver:** `/admin/corridas/uso`. O resumo sai à 00h12 de São Paulo (`workeasy-ride-usage`), sem pessoa nem lugar, e fica por 400 dias. Os contatos são somados na linha do próprio motorista, sem gravação extra. Um contato depois da meia-noite e antes do resumo entra no dia anterior.

## 11. Quando subir cada degrau (DM-14)

O sinal **L06** do e-mail diário avisa aos **70%** dos quatro primeiros limites abaixo; o **L04**, aos 70% dos provedores de mapa.

| Sinal | Aviso | Limite | O que fazer | Quem decide e quem faz |
|---|---|---|---|---|
| Primeira cobrança real | sem aviso | antes dela | Banco pago (US$ 25 por mês), por causa da cópia diária | Dono contrata |
| Mensagens no mês | 1,4 milhão | 2 milhões | Banco pago: 5 milhões | Dono contrata |
| Aparelhos ligados juntos | 140 | 200 | Banco pago: 500 | Dono contrata |
| Motoristas online juntos | 210 | 300 | PostGIS (seção 4) | Desenvolvimento |
| Corridas juntas | 210 | 300 | Serviço só para posições | Dono aprova o custo; desenvolvimento faz |
| Mensagens no mês, já no plano pago | trocar o limite no banco | 3 milhões | Serviço só para posições | Dono aprova o custo; desenvolvimento faz |
| Consultas de rota ou de ordem no dia | 70% | 2.000 e 500 | Servidor próprio de rotas (cerca de R$ 120 por mês) | Dono aprova o custo; desenvolvimento faz |

**Limites escritos** em `private.ride_scale_signals`. Ao contratar o plano pago, eles mudam por migração nova; até lá o aviso continua pelo plano grátis. O número de aparelhos é uma estimativa (motoristas online mais corridas). O exato está no painel do Supabase, em Realtime.
