# Busca de endereços e outros aplicativos de corrida

Como a tela de corridas encontra um endereço de qualquer lugar e entrega a viagem ao Uber, ao 99 ou ao inDrive. Operação e limites: [O22](../operacao/22-central-de-mobilidade.md). Decisões: [DD145 a DD148](../DECISOES.md).

## Caminho de uma busca

1. `WorldPointInput` (entrada direta) ou `RidePointInput` (pedido na rede própria) espera 280 ms depois da última tecla e chama `searchWorldPlaces` em `services/rideLocalMap.ts`.
2. O serviço invoca a Edge Function `ride-geocode` com a sessão da pessoa. O navegador não fala com o geocodificador: a CSP não tem host novo.
3. `ride-geocode/handler.ts` valida o corpo (`{ q, near? }` ou `{ point }`), autentica e chama `ride_geocode_gate`, que exige conta ativa, entrada direta ou cotação ligada, e conta 60 buscas por conta por minuto (`private.ride_geocode_usage`).
4. `_shared/ride-geocoder.ts` consulta o Photon (`GEOCODER_URL`, padrão `https://photon.komoot.io`): só `https`, 5 s de limite, sem seguir redirecionamento, cabeçalhos `Accept` e `User-Agent` fixos. O ponto de referência vai arredondado a duas casas decimais.
5. `ride_geocode_areas` devolve, para cada ponto, a área atendida da rede WorkEasy ou nulo. Se essa leitura falha, as sugestões seguem sem área.
6. A resposta é `{ places: [{ label, context, lat, lng, osm_type, osm_id, area }] }`, com até 8 lugares. Nada do texto ou da resposta é guardado.

Erros: 400 para corpo inválido, 401 sem sessão, 409 com a busca desligada, 429 no limite, 502 quando o geocodificador falha ou responde fora do formato.

## Caminho de um encaminhamento direto

1. `ride_dashboard()` devolve `external_direct`; com ele, `/corridas` mostra `DirectRideRequest`.
2. Com os dois pontos escolhidos, `ExternalRideApps` (modo `points`) lê `ride_external_direct_options()`.
3. No toque, `ride_external_direct_handoff(chave, aplicativo)` registra conta, aplicativo, chave e hora (20 por hora por conta, idempotente pela chave) e grava a auditoria. Os pontos não vão ao servidor.
4. `platform/rideApps.ts` monta o link com os pontos que estão no navegador e abre o aplicativo. É o único lugar que conhece o formato dos links.

## Trocar o geocodificador

Definir `GEOCODER_URL` nos segredos das funções com um serviço compatível com a API do Photon (`/api/?q=&limit=&lat=&lon=` e `/reverse?lat=&lon=`, resposta GeoJSON). Para outro formato, trocar só `_shared/ride-geocoder.ts`: o contrato de `ride-geocode` com a tela não muda.

## Fornecedores com pedido e pagamento (sem uso)

`_shared/ride-providers/` tem o contrato (`quote`, `schedule`, `status`, `cancel`, `finalCost`), o seletor do menor preço (`cheapestQuote`: descarta cotação vencida, acima do teto ou que estoura 8 s; empate fica na ordem dada; taxa do WorkEasy sempre zero) e um fornecedor simulado. Nenhuma função publicada importa esses arquivos. Adaptador real e cobrança dependem do que está em DD148.

## Testes

`test/functions/ride-geocode.test.ts`, `test/functions/ride-providers.test.ts` (rodam também no Deno), `test/mobilidade/entrada-direta.test.tsx`, `test/mobilidade/enderecos-passageiro.test.tsx`, pgTAP 223. A chamada real ao Photon e a abertura dos links em aparelho não têm teste automático.
