# Busca de endereços e outros aplicativos de corrida

Como a tela de corridas encontra um endereço de qualquer lugar e entrega a viagem ao Uber, ao 99 ou ao inDrive. Operação e limites: [O22](../operacao/22-central-de-mobilidade.md). Decisões: [DD145 a DD148](../DECISOES.md).

## Seleção de pontos e mapa

Em `/corridas`, o visitante pode iniciar o trajeto e manter o rascunho na memória durante o login. A entrada pela Home e a volta do login usam o identificador de uso único `retomar` de `lib/rideDraft.ts`, válido por até 15 minutos na mesma página. Links antigos com `destino` ainda fornecem texto para busca. O app remove ambos os parâmetros após a leitura. O [filtro de erros](observabilidade.md) mascara os parâmetros e os caminhos dos recortes do mapa.

A pessoa confirma os pontos. Editar um endereço invalida as coordenadas anteriores. GPS e pino não iniciam geocodificação reversa.

Na entrada direta, a partir de três caracteres, `lib/rideStreetIndex.ts` pode baixar da própria origem o índice de ruas e pontos de referência de São Paulo capital, derivado do [OpenStreetMap](https://www.openstreetmap.org/copyright). O arquivo estático é gerado por `maps/streets.py`. O texto e a posição ficam no aparelho durante essa consulta. As sugestões funcionam sem login, GPS, WebGL ou mapa e representam pontos aproximados, sem garantia de número do imóvel.

O mapa externo da entrada direta só carrega após ativação pelo passageiro. O MapLibre consulta `https://tiles.openfreemap.org`, origem permitida em `connect-src` no site e no desktop. O serviço recebe o IP do aparelho e os recortes pedidos em cada nível de zoom. As sugestões locais usam dados já carregados do mapa. A busca textual e o GPS funcionam sem WebGL. O mapa local da demonstração continua usando o recorte da Saúde.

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

## Fornecedores com pedido e pagamento (sem uso)

`_shared/ride-providers/` tem o contrato (`quote`, `schedule`, `status`, `cancel`, `finalCost`), o seletor do menor preço (`cheapestQuote`: descarta cotação vencida, acima do teto ou que estoura 8 s; empate fica na ordem dada; taxa do WorkEasy sempre zero) e um fornecedor simulado. Nenhuma função publicada importa esses arquivos. Adaptador real e cobrança dependem do que está em DD148.

## Testes

`test/functions/ride-geocode.test.ts`, `test/functions/ride-providers.test.ts` (rodam também no Deno), `test/mobilidade/entrada-direta.test.tsx`, `test/mobilidade/enderecos-passageiro.test.tsx`, pgTAP 223. A verificação autenticada em `scripts/check-ride-geocode-live.mjs` é separada dos testes locais. A abertura dos links em aparelho exige teste manual.
