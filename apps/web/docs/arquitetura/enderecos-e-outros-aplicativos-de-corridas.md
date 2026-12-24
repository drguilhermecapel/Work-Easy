# Busca de endereços e outros aplicativos de corrida

> **Desde 24/12/2026 (DD235), a corrida é só pela rede WorkEasy.** A parte sobre abrir Uber, 99 e inDrive é histórico: as telas saíram e as funções do banco ficam desligadas. A parte de endereços e mapa continua valendo.

Como a tela de corridas encontra um endereço de qualquer lugar e entrega a viagem ao Uber, ao 99 ou ao inDrive. Operação e limites: [O22](../operacao/22-central-de-mobilidade.md). Decisões: [DD145 a DD148](../DECISOES.md).

## Seleção de pontos e mapa

Em `/corridas`, o visitante pode iniciar o trajeto e manter o rascunho na memória durante o login. A entrada pela Home e a volta do login usam o identificador de uso único `retomar` de `lib/rideDraft.ts`, válido por até 15 minutos na mesma página. Links antigos com `destino` ainda fornecem texto para busca. O app remove ambos os parâmetros após a leitura. O [filtro de erros](observabilidade.md) mascara os parâmetros e os caminhos dos recortes do mapa.

A pessoa confirma os pontos. Editar um endereço invalida as coordenadas anteriores. GPS e pino não iniciam geocodificação reversa.

Na entrada direta, a partir de três caracteres, `lib/rideStreetIndex.ts` pode baixar da própria origem o índice de ruas e pontos de referência de São Paulo capital, derivado do [OpenStreetMap](https://www.openstreetmap.org/copyright). O arquivo estático é gerado por `maps/streets.py`. O texto e a posição ficam no aparelho durante essa consulta. As sugestões funcionam sem login, GPS, WebGL ou mapa e representam pontos aproximados, sem garantia de número do imóvel.

O mapa externo da entrada direta só carrega após ativação pelo passageiro. O MapLibre consulta o nosso arquivo em `https://mapas.workeasy.ia.br`, quando configurado, e `https://tiles.openfreemap.org` como reserva (DM-09); as duas origens estão em `connect-src` no site e no desktop. O serviço recebe o IP do aparelho e os recortes pedidos em cada nível de zoom. As sugestões locais usam dados já carregados do mapa. A busca textual e o GPS funcionam sem WebGL. O mapa local da demonstração continua usando o recorte da Saúde.

## Busca e cobertura

A função `ride-geocode` exige sessão e chama `ride_geocode_gate`, que verifica conta ativa e entrada direta ou cotação habilitada. O limite é de 60 consultas por conta por minuto. A função aceita três operações.

| Corpo | Comportamento |
|---|---|
| `{ q, near?, provider: 'geoapify' }` | Após o botão de busca ou Enter, `searchWorldPlaces` envia de 3 a 120 caracteres. Na entrada direta, o navegador arredonda o outro ponto a duas casas decimais para ordenar as sugestões. Sem referência, a Geoapify prioriza o Brasil. O catálogo da rede própria pode dar sugestões durante a digitação sem consulta externa. |
| `{ point, provider: 'geoapify' }` | A função aceita geocodificação reversa de um ponto. A tela não faz essa consulta automaticamente. |
| `{ area_points: [{ lat, lng }] }` | A rede própria verifica um ou dois pontos em `ride_geocode_areas` no servidor. Retorna `{ areas: [...] }` na ordem de entrada, com nulo onde não há cobertura. Não consulta geocodificador externo. |

Nas duas primeiras operações, `_shared/ride-geocoder.ts` consulta apenas o fornecedor informado pela interface. Clientes antigos omitem `provider` e continuam no Photon. Uma falha na Geoapify não aciona o Photon. O servidor usa HTTPS com limite de 10 s, sem redirecionamento ou repetição automática, e não encaminha IP, sessão ou identificador do passageiro. A resposta traz até oito sugestões em `places`, com rótulo, contexto, coordenadas, referência OSM e área. A Geoapify acrescenta `source: 'geoapify'` e `approximate`. Se a consulta de cobertura falhar, as sugestões continuam disponíveis sem área. A função não grava texto ou resposta em tabelas.

O serviço responde com 400 para entrada inválida, 401 sem sessão, 403 sem permissão, 409 com a busca desligada e 429 no limite da conta. A Geoapify tem erros específicos de limite (429), indisponibilidade (503) e tempo esgotado (504). A falha do Photon retorna 502 e a falha na verificação isolada de cobertura retorna 503. Veja a [verificação em homologação](../operacao/22-central-de-mobilidade.md#10-entrada-direta-e-endereço-de-qualquer-lugar).

## Caminho de um encaminhamento direto

1. `ride_dashboard()` devolve `external_direct`; com ele, `/corridas` mostra `DirectRideRequest`.
2. Com os dois pontos escolhidos, `ExternalRideApps` (modo `points`) lê `ride_external_direct_options()`.
3. No toque, `ride_external_direct_handoff(chave, aplicativo)` registra conta, aplicativo, chave e hora (20 por hora por conta, idempotente pela chave) e grava a auditoria. Os pontos não vão ao servidor.
4. `platform/rideApps.ts` monta o link com os pontos que estão no navegador e abre o aplicativo. É o único lugar que conhece o formato dos links.

## Configurar a busca externa

A busca global depende do segredo `GEOAPIFY_API_KEY` nas funções do Supabase. Sem a chave, a função retorna HTTP 503 (`provider_unavailable`) com motivo interno `configuration`, antes de consultar o fornecedor. Apenas o servidor consulta `https://api.geoapify.com/v1/geocode/`. Manter a chave fora do cliente, do repositório e dos logs, inclusive URLs. A política de segurança do navegador não precisa liberar esse domínio. O [plano gratuito](https://www.geoapify.com/pricing/) exige atribuição visível com link para a Geoapify. Manter os créditos das fontes de dados.

Para versões anteriores, `GEOCODER_URL` define a base HTTPS compatível com Photon e tem como padrão `https://photon.komoot.io`. Essa variável não altera o destino da chave da Geoapify. Atualizar os avisos de privacidade e o registro OP-32 se o destinatário mudar.

## Campo único de endereço (plano CP-02)

Na tela única de corrida (`ui_journeys.corrida`), `components/address/AddressSearch.tsx` substitui o campo antigo dentro de `DirectRideRequest simple`. Um campo, com sugestões locais do índice de ruas do pacote (sem rede), "Qual o número?" para rua sem número, "Usar minha posição", "Escolher no mapa", Casa, Trabalho e recentes com o campo vazio. Coordenadas nunca aparecem na tela (nem no confirmar do pino). Ler `services/addressSearch.ts` para as chamadas.

A decisão 18 do plano dá chave própria a cada ajuste que manda mais ao fornecedor. As três ficam numa linha pública, `platform_settings.ride_address`, todas desligadas:

| Chave | Ligada | Desligada (regra de hoje) | Quem confere |
|---|---|---|---|
| `autosearch` | A busca externa sai após 400 ms sem digitar, até 5 por endereço | Só no toque em "Buscar mais endereços" ou Enter | Só a tela |
| `reverse` | Posição e pino viram "Rua X, perto do N" (com conta) | "Minha posição" ou "Ponto no mapa" | `ride-geocode` recusa `{point}` com 409 `ride_feature_disabled` |
| `guest` | Visitante busca por texto, com limite anônimo | Visitante só tem as sugestões locais e o convite para entrar | `public.ride_public_gate` |

**Limite do visitante.** A função de borda reduz o IP a um resumo SHA-256 com sal secreto e o dia (`_shared/public-limit.ts`); o IP nunca vai ao banco. `private.ride_public_usage` guarda resumo, dia e contagem: 30 buscas por resumo por dia (`rate_limited`), 2.000 por dia no serviço inteiro (a resposta vem vazia com `capped: true` e a tela pede conta). Linhas com mais de 2 dias somem a cada chamada. O visitante só busca por texto: ponto e conferência de área continuam exigindo conta. Sal: segredo `RIDE_PUBLIC_SALT` (na falta, a chave de serviço).

**Antes de ligar `guest`.** A função `ride-geocode` é publicada com verificação de JWT. Conferir no ensaio se o portão de funções aceita a chave publicável sem sessão; se recusar, publicar `ride-geocode` sem essa verificação (o próprio handler autentica e aplica o limite).

**Casa e Trabalho.** `private.ride_place_history.tag` (`casa` ou `trabalho`, só em favorito, uma de cada por pessoa) e `public.ride_set_place_tag`. A tela já mostra as marcas; marcar ainda não tem botão, porque favoritos só são gravados com a rede própria ligada.

Ligar: `update public.platform_settings set value = '{"autosearch": true, "reverse": true, "guest": false}' where key = 'ride_address';` no ensaio, pelo roteiro do ensaio. Produção só com a resposta escrita do advogado.

## Preço antes do pedido (CP-04)

`ride-estimate` recebe `{ origin, destination }` só com coordenadas. A ordem é fixa: autenticação ou resumo do visitante, `public.ride_estimate_gate` (rede aberta, áreas, limite do dia), roteador, `public.ride_estimate_options`. Sem rede, a resposta é `{ network: false }` e o roteador não é chamado. O preço vem de `private.ride_class_list`, a mesma lista de `ride_class_options`.

Limites por dia em `private.ride_public_usage`: 100 por conta, 20 por visitante e 1.000 para todos os visitantes (linha `*price`). O sinal `guest_price` de `private.ride_signal_settings` libera o visitante; a tela lê `public.ride_guest_price_open()` antes de enviar qualquer ponto. O preço é refeito pelo servidor na cotação: a estimativa não reserva motorista nem valor.

## Pedido em um toque (CP-05)

`ride-request` exige sessão e recebe `{ key, origin, destination, option, expected_cents, notice }`. A ordem é fixa: `ride_request_begin`, medição (`_shared/ride-measure.ts`, a mesma de `ride-route-measure`), `ride_choose_class`, `ride_quote` e `ride_request_confirm`. As chamadas usam a sessão do passageiro; só a medição usa a chave de serviço.

Respostas: `requested` com a corrida, `price_changed` com o valor novo (nada aceito) ou `other_screen`. Recusa do banco volta como 409 com o próprio código. Erro 5xx ou queda de rede: repetir com a **mesma** `key`, que acha a corrida se ela existir. Recusa definitiva: chave nova.

A versão do aviso está em `private.ride_notice_version()` e em `copy/corrida/tela.ts`; um teste compara as duas.

Depois do pedido, `RideSearchingStep` acompanha a busca (CP-06). `ride_search_view` devolve o tempo, os pontos e a opção ao reabrir a tela. `ride_search_stop` encerra a busca só enquanto ninguém aceitou; outro app e nova tentativa passam por ela antes.

Com motorista, `RideArrivingStep` assume (CP-07). `ride_trip_view` devolve situação, previsão, chegada ao embarque e a identidade do motorista, sem posição. O código vem de `ride_issue_pin`; `useBoardingCode` guarda o código vigente e pede outro ao vencer.

## Fornecedores com pedido e pagamento (sem uso)

`_shared/ride-providers/` tem o contrato (`quote`, `schedule`, `status`, `cancel`, `finalCost`), o seletor do menor preço (`cheapestQuote`: descarta cotação vencida, acima do teto ou que estoura 8 s; empate fica na ordem dada; taxa do WorkEasy sempre zero) e um fornecedor simulado. Nenhuma função publicada importa esses arquivos. Adaptador real e cobrança dependem do que está em DD148.

## Testes

`test/functions/ride-geocode.test.ts`, `test/functions/ride-providers.test.ts` (rodam também no Deno), `test/mobilidade/entrada-direta.test.tsx`, `test/mobilidade/enderecos-passageiro.test.tsx`, `test/endereco/busca-endereco.test.tsx`, pgTAP 223 e `20261221_ride_public_search`. A verificação autenticada em `scripts/check-ride-geocode-live.mjs` é separada dos testes locais. A abertura dos links em aparelho exige teste manual.
