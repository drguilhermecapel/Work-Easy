# O22 · Central de Mobilidade: outros aplicativos ao lado da rede WorkEasy

> **Desde 24/12/2026 (DD235), a corrida é só pela rede WorkEasy.** O que este documento diz sobre abrir outros aplicativos é histórico.

**Estado em 19/12/2026.** A decisão [D17](../DECISOES.md#d17-central-de-mobilidade-outros-aplicativos-ao-lado-da-rede-workeasy) foi **aceita pelo dono** para ligar no ambiente real **sem estimativa de preço**. A migração `20261213130100`, que liga a lista no ambiente real, foi aplicada em produção em 13/12 (execução [49156652328](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49156652328)); o ensaio continua desligado. Foram acrescentadas a **entrada direta** (dois endereços quaisquer, sem a rede WorkEasy) e a **busca de endereços do mundo todo**, descritas na seção 10. Nenhum link foi aberto em aparelho e não há conclusão jurídica registrada para os destinatários. A chamada real ao Photon e o parser foram exercitados com dois locais públicos em 13/12, conforme a [revisão das prioridades](24-prioridades-20261213.md). As correções dessa revisão entraram em `main` pelo PR #231. Em 19/12 a função `ride-geocode` de produção (versão 2, atualizada em 14/12 às 00h21 de São Paulo) foi lida pela API de gestão do Supabase e tem o texto e o tempo limite de 10 s de `main`; o registro de qual execução a publicou não foi encontrado. O site foi publicado em 19/12 a partir de `a6f7c3c` (execução [50486622686](https://github.com/drguilhermecapel/Work-Easy/actions/runs/50486622686)), com as telas do plano de interface. Os aplicativos nativos não foram republicados: a última pré-release é a `v0.1.1`, de 26/11, sem a Central. Em 19/12 o dono escolheu publicar só o site; a recomendação registrada é gerar nova versão dos aplicativos depois do teste em aparelho da seção 5. Nenhum operador foi contatado. As escolhas de engenharia estão em DD133 a DD139 e DD145 a DD148.

## 1. Para que serve

O passageiro informa origem e destino uma vez. Além das opções da rede própria, a tela lista outros aplicativos de corrida (Uber, 99 e inDrive) e abre o que a pessoa escolher, com a viagem já preenchida onde existe formato de link para isso. A pessoa pede e paga a viagem no outro aplicativo, sob os termos dele.

O WorkEasy não consulta esses operadores, não reserva, não cobra, não recebe taxa nem comissão e não acompanha a viagem. Não há contrato nem parceria com Uber, 99 ou inDrive.

## 2. O que o passageiro vê

Além da entrada direta da seção 10, a seção existe na **corrida avulsa** em `/corridas`, em três lugares, e não aparece no transporte vinculado a um atendimento:

- no pedido, depois que a pessoa escolhe um trajeto medido para a ida;
- no pedido, no retorno ou continuação, depois que a pessoa escolhe o trajeto medido desse segundo trecho (lista própria, com os pontos desse trecho);
- em **Viagens**, no trecho cuja busca na rede WorkEasy terminou sem motorista ("A busca terminou sem motorista disponível"), só para o passageiro, quando o trecho foi cotado com trajeto medido e não leva dependente. Ali a seção avisa: "O pedido deste trecho na WorkEasy continua como está: abrir outro aplicativo não o cancela nem o altera." Para cancelar o trecho, a pessoa usa o cancelamento do próprio trecho.

1. Enquanto a lista tiver ao menos um aplicativo, as classes da rede própria têm o título **Rede WorkEasy**. Com a chave ligada e nenhum aplicativo listado, ou se a lista não puder ser lida, a tela fica como sem a lista: sem título, sem seção e sem erro.
2. Abaixo vem **Outros aplicativos**, com o aviso: "A WorkEasy não organiza, não cobra e não acompanha estas viagens. Preço, tempo de espera e motorista aparecem só no aplicativo escolhido. Ao escolher um deles, os pontos de início e de fim da viagem são enviados a esse aplicativo."
3. Um cartão por aplicativo ligado, na ordem fixa Uber, 99, inDrive. O nome aparece em texto, sem logotipo e sem cor de marca. Os cartões não são ordenados nem comparados.
4. A seção continua na página quando a rede própria não tem classe para o trajeto.

| Aplicativo | Texto do cartão | Botão | O que abre |
|---|---|---|---|
| Uber | Com valores de referência: faixa "R$ X a R$ Y", rótulo "estimativa WorkEasy" e "Calculada por distância e tempo com valores de referência de DD/MM/AAAA. O preço é definido no aplicativo." Sem valores: "Sem estimativa. O preço aparece no aplicativo." | Abrir no Uber | `https://m.uber.com/looking?pickup=<JSON>&drop[0]=<JSON>`, cada JSON com `latitude`, `longitude` e `addressLine1`. Sem `client_id`. |
| 99 | O mesmo do Uber. No computador e no app desktop, o cartão avisa: "Neste aparelho, abre o site do 99. Informe a viagem lá." | Abrir no 99 | No celular ou tablet: `taxis99://call?pickup_latitude=…&pickup_longitude=…&pickup_title=…&dropoff_latitude=…&dropoff_longitude=…&dropoff_title=…`. No computador e no Tauri: `https://99app.com/`. |
| inDrive | "Preço combinado com o motorista no aplicativo. Informe o destino lá." Nunca tem estimativa. | Abrir o inDrive | `https://indrive.com/`, sem nenhum ponto no endereço. |

Ao tocar no botão, o app pede ao navegador uma aba em branco dentro do próprio toque (para link web: Uber, inDrive e o site do 99), registra a escolha no servidor e só depois manda essa aba ao link, sem enviar o endereço do WorkEasy como origem (`noreferrer`). Abrir a janela depois da resposta do servidor seria barrado pelo navegador (no Safari, sempre). Em seguida mostra "Abrindo … com os pontos da viagem." (ou "Informe a viagem lá.") e o link **Não abriu? Ir para o site do …**. No 99 esse link leva a `https://99app.com/`. Se o navegador não der a aba, a escolha fica registrada, a tela diz "A escolha foi registrada, mas a janela não abriu sozinha." e mostra o link para a pessoa abrir (**Abrir o Uber com os pontos da viagem**, ou o site); nesse caso a tela não diz "Abrindo". Se o registro falhar, a aba em branco é fechada, nada abre e o erro aparece. Trajeto vencido (a conferência vale 30 minutos) ou com os pontos já apagados é recusado pelo servidor para todos os aplicativos, e a tela diz: "Este trajeto venceu ou os pontos dele não estão mais guardados. Meça o trajeto de novo."

A estimativa é do WorkEasy, não do operador: `maior(mínimo, inicial + km × valor por km + minutos × valor por minuto)`, alargado pela margem para baixo e para cima (padrão 15%). Ela só sai para trajeto com medição conferida.

**O que a tela não diz e não pode passar a dizer:** "mais próximo", "mais barato", "disponível agora", tempo de chegada de motorista, preço do operador, "parceiro", "integrado" ou "oficial". Esses dados não existem no WorkEasy (seção 9).

## 3. Como ligar em cada ambiente

Cada implantação tem um ambiente (`simulation` ou `live`). A lista depende de quatro coisas: o módulo de corridas (`module_enabled`) e a cotação (`quote_enabled`) ligados no ambiente, a chave da lista (`external_apps_enabled`) e cada aplicativo ligado (`enabled`). A cotação entra porque a seção fica dentro do pedido de corrida: parar a cotação para também a lista e os encaminhamentos, no servidor, e o painel diz o motivo. Tudo nasce desligado e nenhuma linha traz número.

O caminho é o painel **Outros aplicativos** de `/admin/corridas/liberacao`, para administrador financeiro com conta ativa. O painel mostra o ambiente, a chave, a validade e se a lista aparece para os passageiros.

**Ensaio (`simulation`).** Um administrador grava na hora, com auditoria.

1. Em **Chave da lista**, usar **Ligar a lista**. Evidência e validade são opcionais. A tela chama `ride_admin_set_external_apps_enabled(p_key, true, p_evidence_ref, p_valid_until, null)`.
2. Em cada aplicativo, marcar **Mostrar … aos passageiros** e usar **Salvar …**. A tela chama `ride_admin_set_external_app(p_key, p_app, true, p_estimate, p_evidence_ref, p_valid_until, p_reason)`, com `p_app` igual a `uber`, `99` ou `indrive` e `p_estimate` nulo quando não há valores.
3. Conferir como passageiro em `/corridas`: pedir corrida avulsa, escolher um trajeto medido e ver as duas seções.

**Ambiente real (`live`).** Vale a Liberação do turno (DD132). **Não ligar antes do aceite de D17 e das respostas da seção 6.**

1. **Propor ligar a lista**, com a referência da evidência arquivada (o parecer jurídico, no repositório restrito) e uma validade futura de até 24 meses. Referência que começa com ficticio, ensaio, test ou teste é recusada.
2. Outro administrador financeiro ativo aprova em **Propostas e decisões**, em até 72 horas. Quem propôs não aprova.
3. Cada aplicativo é uma proposta própria (ligar, ou ligar com valores), com evidência e validade próprias.
4. A lista só vale enquanto a liberação da rede e a validade da chave estiverem em vigor; cada aplicativo só aparece enquanto a validade dele estiver em vigor. Validade vencida conta como desligado, sem ato de ninguém.

**Desligar.** **Desligar a lista** tira a seção de todos os passageiros na hora. Desligar um aplicativo sem valores (**Desligar …**) tira o cartão e apaga os valores de referência dele. No ambiente real os dois atos são de um só administrador, valem na hora e exigem motivo. Desligar não apaga os registros de encaminhamento já feitos.

Não gravar essas tabelas por SQL: as funções do painel guardam antes, depois, motivo e idempotência.

## 4. Valores de referência da estimativa

Só Uber e 99 aceitam valores. O inDrive é recusado pelo banco.

No cartão do aplicativo, no painel, marcar **Com estimativa da WorkEasy** e preencher, tudo junto:

| Campo | Regra |
|---|---|
| Valor inicial, por km e por minuto (centavos) | Inteiros de 0 a 100000 (minuto: até 10000) |
| Valor mínimo (centavos) | Inteiro de 1 a 100000 |
| Margem da faixa (pontos-base) | 0 a 5000; 1500 mostra de 15% abaixo a 15% acima |
| Endereço da fonte | `https`, até 300 caracteres |
| Dia em que os valores foram observados | Até hoje (data de São Paulo) |

No ambiente real, informar valores é sempre proposta com quatro olhos. Para retirar a estimativa e manter o cartão, salvar o aplicativo ligado com **Com estimativa da WorkEasy** desmarcado.

**Fonte aceitável.** Uma página pública do próprio operador, ou de órgão público, que mostre os valores por componente (inicial, km, minuto, mínimo) para a cidade e a categoria, aberta por uma pessoa no navegador no dia informado. Guardar captura da página com a data junto da evidência.

**Fonte não aceitável.** Valores tirados da API, do aplicativo ou de página do operador por automação ou raspagem; valores de uma corrida própria generalizados para a cidade; números de blog, comparador ou notícia sem a tabela do operador; valores de memória. Na dúvida, deixar sem estimativa: o cartão continua funcionando e diz que não há estimativa.

Rever os valores quando a fonte mudar e, no mínimo, a cada vencimento da validade. A data mostrada no cartão é a da observação, então valor antigo fica visível como antigo. Se a resposta do advogado ao risco (d) de D17 for contrária à estimativa, deixar todos os aplicativos sem valores.

## 5. Teste em aparelho: PENDENTE

**Nada desta lista foi executado.** Os testes automatizados conferem a montagem dos links e o comportamento da tela com o servidor simulado; nenhum link foi aberto em Android, iOS, PWA ou desktop. O formato `taxis99://call` não tem documentação oficial atual e não foi exercitado em 2026. Registrar cada linha com aparelho, versão do sistema, versão do aplicativo do operador, data e resultado.

| # | Onde | O que conferir | Resultado |
|---|---|---|---|
| 1 | Android, app WorkEasy, Uber instalado | **Abrir no Uber** abre o aplicativo com embarque e destino preenchidos nos pontos do trajeto | pendente |
| 2 | Android, navegador e PWA, Uber instalado e não instalado | O link abre o aplicativo ou o site do Uber com os dois pontos, na aba pedida dentro do toque; com janelas barradas, aparece o link **Abrir o Uber com os pontos da viagem** e ele funciona | pendente |
| 3 | iOS, app WorkEasy e Safari/PWA, Uber instalado e não instalado | O mesmo dos itens 1 e 2 | pendente |
| 4 | Android e iOS, 99 instalado | **Abrir no 99** abre o aplicativo; anotar se origem e destino chegam preenchidos | pendente |
| 5 | Android e iOS, 99 não instalado | Nada quebra: a página do WorkEasy continua utilizável e **Não abriu? Ir para o site do 99** abre `https://99app.com/` | pendente |
| 6 | Android e iOS, app nativo | O esquema `taxis99:` sai do WebView sem entrada nova nos manifestos; se for barrado, anotar a mensagem | pendente |
| 7 | Android e iOS | **Abrir o inDrive** abre `https://indrive.com/` (ou o aplicativo, se o sistema o associar ao site) | pendente |
| 8 | Desktop (Tauri) e navegador de computador | Uber e inDrive abrem no navegador; o cartão do 99 avisa que abre o site e abre `https://99app.com/` | pendente |
| 9 | PWA instalada, Android e iOS | Os links saem da PWA e a pessoa consegue voltar ao WorkEasy | pendente |
| 10 | Qualquer um | Rótulo com acento, `&`, `#` e aspas chega legível no aplicativo de destino | pendente |

Se o item 4 mostrar que o 99 abre sem preencher a viagem, trocar o texto do cartão e da confirmação para dizer que a pessoa informa a viagem lá, antes de ligar o 99. Se o item 6 falhar, o 99 fica desligado no app nativo até nova decisão: os diretórios `android/` e `ios/` não foram alterados.

## 6. Antes de ligar em produção

| # | Condição | Quem | Estado |
|---|---|---|---|
| 1 | Aceite de D17 pelo dono, registrado em DECISÕES | dono | **feito em 13/12/2026**, sem estimativa. As linhas 2 a 6 seguem sem resposta e foram assumidas pelo dono como risco residual; as linhas 7 e 8 continuam pendentes |
| 2 | Resposta escrita ao risco (a): termos da API da Uber, III.G(e), e se um link simples é uso dos serviços da API | advogado | pendente |
| 3 | Resposta ao risco (b): papel do WorkEasy no Decreto municipal 56.981/2016 ao encaminhar passageiros a OTTCs | advogado | pendente |
| 4 | Resposta ao risco (c): uso dos nomes dos operadores | advogado | pendente |
| 5 | Resposta ao risco (d): redação da estimativa frente ao CDC, art. 31 | advogado | pendente |
| 6 | Resposta ao risco (e): LGPD no envio dos pontos ao aplicativo escolhido; texto da Política de Privacidade; aprovação da OP-32 | advogado e encarregado | pendente |
| 7 | Itens da seção 5 executados nos aparelhos do piloto, com registro | operação e mobile | pendente |
| 8 | Ensaio completo no ambiente `simulation`, inclusive desligar e conferir que a seção some | operação | pendente |
| 9 | Parecer arquivado e sua referência usada como evidência da proposta no console | dono e financeiro | pendente |

Se alguma resposta restringir um operador, ligar só os demais: cada aplicativo tem chave própria. Uma resposta contrária ao risco (a) mantém o Uber desligado.

## 7. Dados guardados e prazo

| Dado | Onde | Prazo e saída |
|---|---|---|
| Encaminhamento: conta, aplicativo, trajeto medido, área de origem e de destino, faixa que estava na tela (se havia), chave de idempotência, data | `private.ride_external_handoffs` | 30 dias, pela rotina de expurgo das corridas (agendada a cada 5 minutos); apagado na exclusão da conta; incluído no download de dados (`external_handoffs`) |
| Auditoria do encaminhamento: ambiente e aplicativo | trilha de auditoria (`ride.external_handoff`) | prazo da trilha de auditoria, que esta entrega não alterou |
| Chave, aplicativos, valores de referência, fonte, evidência, validade e quem alterou | `private.ride_network`, `private.ride_external_apps` e auditoria | configuração; sem dado de passageiro |

O registro de encaminhamento não guarda coordenada nem endereço. Os dois pontos que entram no link do Uber e do 99 são os do trajeto que a própria pessoa mediu; o servidor só os devolve ao passageiro de um trajeto avulso (sem atendimento e sem cliente do atendimento), dentro da validade do trajeto e enquanto existirem, e nada é devolvido para o inDrive. A partir do link, os pontos passam a ser tratados pelo operador escolhido, fora do WorkEasy. Limite de 20 encaminhamentos por conta por hora. O registro diz que a pessoa tocou no botão; não diz se a viagem foi pedida. Operação em [OP-32](../juridico/07-registro-das-operacoes-de-tratamento.md).

## 8. Frente comercial, para depois

Nada disto foi pedido ou enviado. Só faz sentido depois do aceite de D17.

| Operador | O que pedir | O que mudaria |
|---|---|---|
| Uber | Acesso aos endpoints de estimativa de preço e tempo, e Guest Rides (ver [minuta 1 de O15](15-consulta-a-operadores.md)). Perguntar por escrito se os termos permitem exibição ao lado de outros operadores | Preço e espera do próprio operador, dentro do que os termos autorizarem |
| 99 | 99 Empresas (API corporativa) e o formato atual, documentado, do link de pedido | Link confirmado no lugar do melhor esforço; eventual reserva corporativa |
| inDrive | Existência de link com viagem preenchida ou de API para terceiros | Hoje não há nada a integrar |

Preço, espera ou reserva reais de um operador entrariam pelo contrato `MobilityProvider` de [ARQUITETURA](../ARQUITETURA.md#contrato-de-fornecedor-e-recuperação): no servidor, com credencial e capacidades declaradas por conta e ambiente (`quote` e `availability` primeiro). O dado do operador, com fonte e horário, **substituiria** a estimativa própria daquele aplicativo; os dois não aparecem juntos. Qualquer exibição lado a lado de dados de operadores depende de permissão contratual expressa de cada um, e é nova decisão do dono.

## 9. Limites

- **"Mais próximo" não existe.** O WorkEasy não sabe onde estão os motoristas dos operadores, nem quantos há, nem o tempo de chegada. Não afirmar nem sugerir.
- **Preço do operador não existe.** A faixa é estimativa própria, com valores digitados e datados. Tarifa dinâmica, promoções, categoria e pedágio não entram na conta. A faixa pode ficar longe do preço real.
- **Sem ordem por valor e sem "mais barato".** A ordem dos cartões é fixa.
- **O link do 99 é melhor esforço.** Pode não abrir ou abrir sem preencher a viagem. No celular ele é aberto depois da resposta do servidor, e o navegador pode barrar essa navegação; o link do site fica na tela.
- **Aba em branco no app nativo e no Tauri não foi exercitada.** Se `window.open` não devolver a aba, vale o link mostrado na tela.
- **inDrive não recebe a viagem.** A pessoa digita o destino lá.
- **Só corrida avulsa, com trajeto medido e dentro da validade, e com módulo e cotação ligados.** O servidor recusa trajeto vinculado a um atendimento, trajeto vencido e qualquer pedido com a cotação desligada, mesmo com a chave ligada (pgTAP 220).
- **No trecho sem motorista vale a medição do próprio trecho**, sem o prazo de 30 minutos do trajeto, enquanto os pontos estiverem guardados. O servidor recusa trecho de outra pessoa, trecho com busca em curso ou já atendido, viagem vinculada a atendimento e trecho que leva dependente (pgTAP 221). Com os pontos já apagados, a lista ainda aparece, mas o encaminhamento ao Uber e ao 99 é recusado e a tela manda informar a viagem no aplicativo; o inDrive, que não recebe pontos, continua abrindo. Trecho cotado só por bairro, sem trajeto medido (possível no ensaio), não tem a lista. O trecho pedido na WorkEasy não é cancelado nem alterado: a pessoa pode acabar com duas viagens se não cancelar uma delas.
- **Trecho cancelado ou com motorista não tem a lista**, e com a cotação desligada ela some também do trecho sem motorista.
- **Sem medição de resultado.** O WorkEasy não sabe se a viagem aconteceu, quanto custou ou como foi. Não há suporte do WorkEasy para viagens feitas em outro aplicativo.
- **Efeito sobre a rede própria não medido.** A lista pode desviar pedidos dos motoristas da rede WorkEasy.

## 10. Entrada direta e endereço de qualquer lugar

**Revisão da interface de 19/12/2026, sujeita à publicação.** Em `/corridas`, o passageiro escolhe **Embarque** e **Destino** por busca, GPS, coordenadas ou pino no mapa. Visitantes podem iniciar o trajeto e retomar o preenchimento após entrar na conta. Com dois pontos distintos e a sessão ativa, aparecem as opções habilitadas da seção 2, sem estimativa. Onde a rede própria recebe pedidos, o passageiro pode reaproveitar os pontos para planejar uma corrida WorkEasy.

**Do que depende.** Só da chave da lista e de cada aplicativo ligado (seção 3) e, no ambiente real, das validades. Não depende do módulo de corridas, da cotação, da liberação da rede, de área atendida nem de trajeto medido. **Desligar a lista** tira também a entrada direta, na hora. O painel **Outros aplicativos** mostra a linha "Entrada direta: aparece / não aparece".

**Sugestões de São Paulo capital.** A partir de três caracteres, a entrada direta pode baixar da mesma origem o índice de ruas e pontos de referência derivado do [OpenStreetMap](https://www.openstreetmap.org/copyright). A pesquisa nesse arquivo ocorre no aparelho sem enviar o texto ou a posição. Funciona para visitantes, mesmo sem GPS ou mapa. As sugestões podem indicar apenas um trecho aproximado. Confira o ponto e o número.

**Busca global.** Após login, o botão de busca e a tecla Enter acionam `ride-geocode` com `provider: 'geoapify'`. A função envia à Geoapify o texto digitado e, quando o outro ponto já foi escolhido, sua posição aproximada, arredondada a duas casas decimais. A Geoapify recebe o IP do servidor. Clientes antigos omitem `provider` e continuam usando o Photon. Não há troca automática de fornecedor. A função limita o uso a 60 consultas por conta por minuto e 300 por dia. O modo `area_points` verifica as regiões da rede própria internamente.

**Mapa opcional.** Após a ativação, o navegador carrega as áreas visíveis do nosso arquivo (DM-09), quando configurado, ou do OpenFreeMap. Quem fornece o mapa recebe o IP do aparelho, os recortes e o nível de zoom. O aparelho pode sugerir locais dos recortes carregados, inclusive se a busca global falhar. Confira o pino antes de prosseguir. A cobertura cartográfica não garante motorista disponível.

**Dados guardados.** Na entrada direta, `private.ride_external_handoffs` registra conta, aplicativo, chave e hora, sem trajeto, área, coordenada, endereço ou faixa. Os registros entram na rotina de expurgo depois de 30 dias e as contagens por conta e minuto de `private.ride_geocode_usage` depois de uma hora. `private.ride_geocode_daily` guarda, por conta, só o último dia de uso e o número de buscas desse dia. A função não grava o texto ou as respostas em tabelas. A [análise de localização](../juridico/12-localizacao-d17-20261213.md) detalha a auditoria e as pendências de retenção.

**Limites.**

- **Mapa indisponível.** Sem WebGL ou com falha das duas fontes do mapa, use a busca textual, o GPS ou coordenadas.
- **Qualidade dos endereços.** A busca pode devolver só a rua. Confira as sugestões aproximadas e corrija o ponto antes de pedir.
- **Limites de terceiros.** O [plano gratuito da Geoapify](https://www.geoapify.com/pricing/) prevê 3.000 créditos por dia e até 5 requisições por segundo para o projeto. Conferir o plano e a cota disponível antes de publicar. Manter a atribuição visível “Powered by [Geoapify](https://www.geoapify.com/)” e os créditos das fontes de dados. O Photon e o OpenFreeMap também podem limitar o uso. Evite repetir consultas automaticamente.
- **O WorkEasy não cobre onde os operadores atuam.** A tela aceita qualquer endereço; se o aplicativo escolhido não atende aquela cidade, é ele que avisa.

### Homologação e publicação

A publicação da busca global depende do segredo `GEOAPIFY_API_KEY` nas funções do Supabase e de verificação autenticada em cada ambiente. Nunca incluir essa chave no site, nas variáveis `VITE_*`, no repositório ou em logs. Uma consulta pública ao Photon fora do Supabase não comprova a disponibilidade da busca hospedada.

1. Publicar `ride-geocode` antes do site. Uma função antiga pode ignorar `provider` e enviar a pesquisa ao Photon. Em teste isolado sem chave, confirmar HTTP 503, categoria `configuration` e nenhuma chamada externa. Com o segredo configurado, verificar que uma busca com `provider: 'geoapify'` devolve sugestões com `source: 'geoapify'` e que o contrato sem `provider` continua compatível.
2. Usar conta de teste ativa, entrada direta habilitada e locais públicos. Em `apps/web`, executar `node scripts/check-ride-geocode-live.mjs` com Node 22.18+, URL do projeto em `SUPABASE_URL`, chave pública em `VITE_SUPABASE_PUBLISHABLE_KEY` ou `VITE_SUPABASE_ANON_KEY` e sessão de teste em `WORKEASY_TEST_ACCESS_TOKEN`. O teste consome cota. Na interface, buscar o MASP pelo botão e a Torre Eiffel por Enter. Conferir HTTP 200, sugestões coerentes, atribuição e manutenção dos pontos ao inverter o trajeto.
3. Sem login, GPS ou mapa, digitar “Aratãs” e conferir o trecho aproximado de São Paulo. Inspecionar o download do índice na própria origem, sem consulta ou posição na URL. Digitar, usar GPS e mover o pino não devem acionar a busca global. Conferir que nenhum pedido a `tiles.openfreemap.org` antecede a ativação do mapa. Simular falha da busca e testar sem WebGL.
4. Com a rede de ensaio disponível, conferir um ponto atendido e outro fora da área. A chamada `area_points` não deve consultar o geocodificador. Executar a matriz da seção 5 sem pedir uma corrida real.
5. Na publicação, repetir a ordem da homologação e conferir as respostas autenticadas antes de liberar o site. Se precisar reverter, manter a função compatível enquanto houver clientes que anunciam a Geoapify.

Na inicialização, o evento interno `ride_geocode_ready` informa em `geoapifyConfigured` se há chave configurada, sem validar a chave ou o fornecedor. O índice local pode ser publicado independentemente da ativação global, desde que a função compatível já esteja publicada. Em falha, consultar os eventos `ride_geocode_failure`. Para `configuration`, conferir a presença da chave da Geoapify ou, nos clientes antigos, a base HTTPS em `GEOCODER_URL`. Verificar a saída de rede para `network` ou `timeout`, o status do fornecedor para `http`, o formato GeoJSON para `invalid_json` ou `invalid_response` e a RPC interna para `areas`. Registrar versão, ambiente, fornecedor, categoria e status, sem URL, credenciais, texto, coordenadas ou identificador do passageiro.

## 11. O WorkEasy pedir e pagar a viagem (pedido do dono, 13/12/2026)

O dono pediu que o WorkEasy chame Uber, 99 ou inDrive pelo menor preço e repasse ao operador todo o valor recebido. Isso não se resolve só com código (DD148):

| Operador | Caminho | O que falta |
|---|---|---|
| Uber | Uber para Empresas, API de viagens para convidados: estimativa, pedido, cancelamento e recibo, com fatura para a conta empresarial | Conta empresarial, aprovação do acesso à API e resposta escrita sobre mostrar o preço ao lado de concorrentes |
| 99 | 99 Empresas (API corporativa) | Contrato e documentação da API |
| inDrive | Não há API pública e o preço é combinado com o motorista | Nada a integrar: fica só "abrir o aplicativo" |

**O que já existe no código, sem uso.** `supabase/functions/_shared/ride-providers/`: o contrato de fornecedor (`quote`, `schedule`, `status`, `cancel`, `finalCost`), a escolha do menor preço entre as cotações válidas e um fornecedor simulado para os testes. Não há adaptador real, tela, função publicada nem cobrança. O repasse integral é uma regra do seletor: o valor cobrado do passageiro é o valor cotado pelo operador, sem acréscimo do WorkEasy.

**Antes de ligar qualquer parte disto.** (1) Credencial de teste de ao menos um operador. (2) Resposta do advogado: receber do passageiro e pagar o operador é intermediação de pagamento; qual é o enquadramento no Decreto municipal 56.981/2016, quem emite nota e de quê, e como fica o cancelamento com custo. (3) Decisão do dono sobre quem arca com a diferença entre a cotação e o custo final da viagem.

**Mensagens aos operadores.** Prontas para envio em [O15](15-consulta-a-operadores.md): Minuta 3 (Uber) e Minuta 4 (99). **Nada foi enviado.** Arquitetura: [busca de endereços e outros aplicativos](../arquitetura/enderecos-e-outros-aplicativos-de-corridas.md).

Código: [migração](../../supabase/migrations/20261212090000_ride_external_apps.sql) · [links](../../platform/rideApps.ts) · [seção do passageiro](../../components/mobility/ExternalRideApps.tsx) · [painel](../../pages/admin/rideActivation/ExternalAppsPanel.tsx) · [pgTAP 220](../../supabase/tests/database/220_ride_external_apps.test.sql) · [migração do trecho](../../supabase/migrations/20261212100000_ride_external_apps_leg.sql) · [pgTAP 221](../../supabase/tests/database/221_ride_external_apps_leg.test.sql) · [adaptadores nativos](../arquitetura/nativo.md) · [migração da entrada direta](../../supabase/migrations/20261213130000_ride_external_direct.sql) · [ato do dono](../../supabase/migrations/20261213130100_ride_external_owner_act.sql) · [busca de endereços](../../supabase/functions/ride-geocode/handler.ts) · [tela da entrada direta](../../components/mobility/DirectRideRequest.tsx) · [pgTAP 223](../../supabase/tests/database/223_ride_external_direct.test.sql) · [contrato de fornecedor](../../supabase/functions/_shared/ride-providers/contract.ts)


## Complemento de privacidade e validação de 13/12/2026

A [revisão das prioridades](24-prioridades-20261213.md) registrou o comportamento de 13/12. Naquela versão, a busca externa pelo Photon dependia do botão específico e o GPS da entrada direta não disparava geocodificação reversa. A seção 10 descreve a revisão seguinte. A referência do outro ponto é arredondada no navegador. Os avisos indicam os dados transmitidos por aplicativo e aparelho. A 99 oferece nova tentativa sob um clique, reaproveitando a escolha já registrada.

A política pública passa à edição `2026-12`, mantendo o aviso de revisão jurídica. A [análise de localização](../juridico/12-localizacao-d17-20261213.md) e a OP-32 registram os dados, o vínculo remanescente na auditoria e as condições externas que ainda precisam ser comprovadas. As escolhas D17 sem estimativa e DD148 sobre contratos e pagamento ficam preservadas.

## Tela única sem motoristas: "Avise-me" e outros apps sem conta (21/12/2026, plano CP-01 e CP-03)

> **Mudança de 25/12/2026:** o "Avise-me" saiu da tela, porque ninguém envia esse aviso.

Com `ui_journeys.corrida` mostrando a tela nova, `/corridas` termina em algo útil mesmo sem motoristas da WorkEasy:

- **Sem rede:** "Ainda não temos corridas", com "Voltar ao início" como única ação. É a mesma tela para quem entrou e para quem não entrou. Quem já tinha pedido o aviso vê também "Não quero mais ser avisado".
- **Outros apps ligados:** embarque e destino, a lista de outros aplicativos (mesmo aviso, sem preço, sem comparação, sem logotipo, sem a palavra "parceiro").
- **"Avise-me", o que ficou guardado:** só a região de quem pediu (2 casas decimais, cerca de 1 km), em `private.ride_area_interest`: 1 linha por pessoa e região, até 5 regiões por pessoa. Nenhuma tela pede mais a posição para isso. Cada pessoa lê e cancela só as próprias regiões (`ride_notify_me_status`, `ride_notify_me_cancel`). A administração lê só a contagem por região (`admin_ride_area_interest`), nunca quem. Conta apagada não deixa região guardada.
- **Outros apps sem conta:** `ride_external_direct_public()` devolve a mesma lista de `ride_external_direct_options` para quem não entrou, só com a entrada direta ligada **e** a chave interna `ride_guest_external_enabled` ligada. A chave começa desligada; ligar em produção depende da resposta escrita do advogado (decisão 18 do plano). Para o visitante nada é registrado: nem escolha, nem ponto. O link é montado no navegador, como para quem tem conta.

O aviso de "chegamos à sua região" não é enviado. A função `ride_notify_me` continua no servidor, sem tela que a chame. O pedido só volta à tela junto com o envio.

Código: [migração](../../supabase/migrations/20261221130001_ride_area_interest.sql) · [tela](../../pages/mobilidade/RideScreen.tsx) · [tela sem rede](../../components/mobility/screen/RideNoNetwork.tsx)
