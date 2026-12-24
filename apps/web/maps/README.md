# Mapa local de Saúde, São Paulo

O app inclui uma amostra de vias, edifícios e estabelecimentos para ensaiar a busca e a rota por automóvel. Os arquivos cartográficos ficam na mesma origem do app. O painel de ensaio em `/corridas` desenha um trajeto calculado com OSRM entre Italianinho VB e Oggi Sorvetes. Distância e duração usam o perfil de velocidade do grafo. A posição escolhida pelo passageiro precisa ser confirmada no embarque.

## Dados e licença

`saude.osm.bz2` contém o recorte público de 27/11/2026, limitado para exibição a oeste −46.6430, sul −23.6230, leste −46.6350 e norte −23.6160. O arquivo conserva os nós das vias, sentidos, acessos e relações de conversão. O processo de seleção remove usuários e identificadores de edição. O extrato e os tiles derivados são disponibilizados sob ODbL 1.0 com atribuição a © OpenStreetMap contributors. A versão redistribuída do extrato acompanha o código. [Fonte do recorte](https://api.openstreetmap.org/api/0.6/map?bbox=-46.6430,-23.6230,-46.6350,-23.6160) · [Atribuição](https://www.openstreetmap.org/copyright) · [Licença ODbL](https://opendatacommons.org/licenses/odbl/1-0/)

Para atualizar o exemplo, baixar o XML da área, executar `python3 extract.py snapshot CAMINHO.osm` e `python3 extract.py tiles` neste diretório. A segunda etapa usa GDAL com o driver vetorial PMTiles. Verificar os nomes, o sentido das vias e os dois pontos de ensaio antes de atualizar a revisão. Para uma região maior, usar um extrato regional autorizado e processá-lo fora do app. [Extratos do Sudeste](https://download.geofabrik.de/south-america/brazil/sudeste.html)

A prévia estática usa o mesmo recorte e pode ser regenerada com `python3 maps/preview.py` em `apps/web`, com Pillow instalado.

## Roteamento e busca

1. Em `apps/web/maps`, executar `docker compose up -d`. O primeiro serviço prepara o grafo MLD com o perfil de automóvel do OSRM 6. O segundo atende requisições na porta local 5017. Um teste reproduzível é `curl --fail 'http://127.0.0.1:5017/route/v1/driving/-46.6367045,-23.6206567;-46.6355272,-23.6179524?overview=full&geometries=geojson'`. O grafo distribuído devolve cerca de 401 m e 79 s.
2. Para uma Edge Function na rede Docker do Supabase local, conectar o contêiner do roteador com `docker network connect --alias workeasy-router supabase_network_workeasy "$(docker compose ps -q router)"`. Configurar `OSRM_URL=http://workeasy-router:5000` exclusivamente no backend. O navegador recebe o traçado autorizado para o participante.
3. Depois da migração que cria `private.ride_places_osm` e `private.ride_route_areas`, importar somente no projeto local de simulação com `python3 extract.py import-sql | docker exec -i supabase_db_workeasy psql -U postgres -d postgres -X -v ON_ERROR_STOP=1`. A transação atualiza o índice de lugares e o polígono de demonstração. As autorizações comerciais, os turnos e o orçamento têm registros independentes. O importador recusa um projeto marcado como real.
4. O arquivo `saude.pmtiles` deixou de ser usado pelas telas (DM-09) e sai na limpeza da tela antiga, com `LocalRideMap.tsx`. As telas usam o mapa da região metropolitana, abaixo.

## Mapa da região metropolitana (DM-09)

`metro.sh` gera um arquivo único com ruas, edifícios, comércio e nomes dos 39 municípios, no formato OpenMapTiles, a partir do extrato do Sudeste da Geofabrik. O aplicativo usa esse arquivo quando `VITE_RIDE_PMTILES_PATH` está preenchida. O OpenFreeMap entra sozinho, uma vez, se o arquivo falhar, demorar mais de 8 s ou não cobrir o ponto. Dados © colaboradores do OpenStreetMap (ODbL), esquema © OpenMapTiles (CC-BY); a tela mostra os dois créditos.

### Ligar pela primeira vez (dono, cerca de 30 minutos, R$ 0 na franquia de 10 GB)

1. No Cloudflare, abra R2 e habilite o serviço. Ele pede um cartão.
2. Crie um bucket, por exemplo `workeasy-mapas`. Em Settings, Custom Domains, ligue `mapas.workeasy.ia.br`. Mantenha o endereço `r2.dev` desligado.
3. Em Settings, CORS Policy, cole:

```json
[{ "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "HEAD"], "AllowedHeaders": ["range", "if-match"], "ExposeHeaders": ["etag", "content-range", "content-length"], "MaxAgeSeconds": 86400 }]
```

4. Gere e envie os arquivos, como na atualização mensal.
5. Antes de preencher a variável em produção, confira com o advogado o parágrafo do mapa na política de privacidade: ele hoje cita só o OpenFreeMap, e o Cloudflare passa a receber IP e região vista.

### Atualização mensal

1. Em `apps/web`, com Java 21, `curl`, `unzip` e 8 GB livres:

```sh
maps/metro.sh /caminho/de/trabalho
```

2. Envie o conteúdo de `publicar/` para a raiz do bucket. As fontes (`fonts/`) só vão na primeira vez.
3. Confira a leitura por pedaços. A resposta precisa ser 206 com `access-control-allow-origin`:

```sh
curl -sD - -o /dev/null -H 'Origin: https://workeasy.ia.br' -H 'Range: bytes=0-16383' https://mapas.workeasy.ia.br/metro-AAAAMMDD.pmtiles
```

4. Troque `VITE_RIDE_PMTILES_PATH` no ambiente `production` do GitHub pelo novo endereço e publique o site.
5. Apague o arquivo antigo depois de 30 dias: páginas e aplicativos já abertos ainda o usam. Cada data tem nome próprio; nunca grave por cima.

**Voltar atrás:** esvazie a variável e publique. O aplicativo volta ao OpenFreeMap.

## Ensaio da jornada do passageiro

Com o extrato importado no banco local de testes, as migrações aplicadas, os auxiliares de pgTAP carregados e o OSRM em execução, rode em `apps/web`:

```sh
WORKEASY_OSRM_URL=http://127.0.0.1:5017 WORKEASY_ROUTING_DB_PORT=5432 \
  npm test -- test/local/ride-route-local-smoke.test.ts
```

A porta é a do PostgreSQL **dentro** do contêiner local `supabase_db_workeasy`. O teste exige o ambiente `simulation`, encontra os dois estabelecimentos pelo índice importado, envia os pontos confirmados ao handler de medição e verifica os 401 m de percurso. Em seguida, compara a classe de um veículo de ensaio, aceita a cotação e verifica a criação de um trecho em procura de motorista. A transação reverte todos os dados de passageiros, turnos e solicitações ao encerrar.

## Sugestões locais de São Paulo

O arquivo público [sp-20261218.json.gz](../public/maps/sp-20261218.json.gz) é uma base derivada de © [colaboradores do OpenStreetMap](https://www.openstreetmap.org/copyright), distribuída sob a [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). A [Geofabrik](https://download.geofabrik.de/south-america/brazil/sudeste.html) forneceu o extrato do Sudeste de 18/12/2026. A busca funciona no aparelho com um único download da mesma origem. O texto e os pontos do trajeto não fazem parte do pedido desse arquivo.

Cada linha contém nome, índice do distrito, latitude e longitude em centésimos de milésimo de grau e nome normalizado. Pontos de referência podem incluir outros nomes e o endereço do estabelecimento. A geometria da rua usa um trecho representativo por distrito, sem interpolar números de imóveis. A confirmação pelo passageiro é necessária. Os dados têm lacunas e não comprovam cobertura operacional de transporte.

Para atualizar o arquivo, obtenha o extrato regional e execute em `apps/web` com Python 3.12 em ambiente virtual.

```sh
python3 -m pip install osmium==4.4.0 shapely==2.2.0
python3 maps/streets.py /caminho/sudeste-261218.osm.pbf
npm test -- test/mobilidade/indice-de-ruas.test.ts
```

A [entrada original](https://download.geofabrik.de/south-america/brazil/sudeste/sudeste-261218.osm.pbf) tinha SHA-256 `b5342b9396e09a2b8b977077dc46b1c04e65282b7db59a4d6a80691a9f80fe02`. O gerador usa o código IBGE de São Paulo para selecionar os 96 distritos. Ao mudar o extrato, substitua a data no gerador, no cliente de busca e nesta documentação. Versione a base compactada e confira as sugestões de referência antes de publicar. O servidor de produção não precisa de Python nem do extrato regional.
