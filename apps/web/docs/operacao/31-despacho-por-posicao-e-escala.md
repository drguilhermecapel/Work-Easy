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

**Ainda não muda nada no despacho.** Quem grava a posição é o DM-02 (seção 5), e quem usa a proximidade é o DM-03.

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
- **Rede real:** um administrador só consegue voltar para `areas`. Ligar `proximity` exige duas pessoas (DD132) e chega com o DM-03.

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

O servidor contratado pode ser mais lento, e a medida não inclui gravações ao mesmo tempo. O DM-14 repete a conta com carga.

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
