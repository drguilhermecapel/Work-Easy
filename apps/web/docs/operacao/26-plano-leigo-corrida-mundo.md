# Plano Work Easy: simples para o leigo, corrida no padrão Uber, base para o mundo

> **Mudança de 24/12/2026 (DD235):** a corrida é só pela rede WorkEasy. Onde este plano fala em oferecer ou abrir outros apps, vale a tela "Ainda não temos corridas", com "Voltar ao início".

Aprovado pelo dono em 21/12/2026. Caminhos de arquivo são relativos a `apps/web/`, salvo `.github/`. Fichas por pacote em [`plano/`](plano/README.md). Prazos são estimativas (±30%). Semana 1 = semana de 21/12/2026.

**Como ler.** Para decidir, leia as seções 1 a 5, 7, 8 e 10. As seções 6, 9, 11 e os apêndices servem a quem executa. Termos técnicos estão no Apêndice B.
**Revisão.** Esta versão passou por 6 críticos independentes (código, viabilidade, leigo, mobilidade, negócio, completude; 101 achados, 10 graves, cada um com evidência no código ou em fonte pública); as correções já estão no texto. As afirmações de maior peso sobre o código foram reconferidas (comissão de 10% em todo serviço, segunda costura do despacho, aviso da corrida, sinais da corrida). A verificação independente dos demais achados ficou pendente; o que ela corrigir entra nas fichas de LO-01.

## 1. Contexto

**Pedido do dono.** O site está complexo demais para uma pessoa leiga; a mobilidade não tem o nível de um
Uber; o objetivo é virar uma plataforma de nível mundial que liga quem quer trabalhar a quem precisa do serviço.

**O que o diagnóstico encontrou** (5 frentes; 24 leitores de código e 5 pesquisadores; 263 achados checados por
verificadores independentes: 220 confirmados, 42 corrigidos em detalhe, 1 não verificável, 0 refutados; produção e
ensaio consultados só em leitura):

| Fato | Evidência |
|---|---|
| O produto mostra a máquina inteira: 4 produtos na mesma superfície (serviços, corridas, plantões de equipe, cuidado); menu do celular com 6 itens para o visitante e 9 a 11 para conta logada | `components/navItems.ts:35-63`, `components/Navbar.tsx:128-157` |
| Pedir um serviço exige saber o nome da profissão entre 1.710; "minha pia está vazando" devolve zero | `utils/search.ts`, `catalog/search.ts` |
| O pedido custa 15 a 19 toques, o login chega no fim e a pessoa cai em "Propostas recebidas (0)" por até 7 dias | `pages/cliente/Pedido.tsx`, `pages/cliente/PedidoDetalhe.tsx` |
| Quem quer trabalhar preenche 24 a 27 campos, espera aprovação manual sem prazo e sem aviso, e encontra 10 abas | `pages/pro/Cadastro.tsx`, `components/pro/ProNav.tsx` |
| A corrida não é um Uber incompleto, é outro paradigma: cotação com aceite, área e turno declarados, plantão humano. 7 toques e 2 campos digitados antes de pedir; preço só depois de "Medir trajeto" | `test/mobilidade/pedido-guiado.test.tsx` |
| O passageiro não tem tempo real: consulta a cada 15 a 30 s; o carro só aparece depois do embarque; a previsão de chegada é digitada pelo motorista | `pages/mobilidade/Corridas.tsx`, `supabase/migrations/20261127000401_ride_telemetry.sql` |
| O despacho escolhe por área do turno e por uma matriz manual de minutos, nunca pela posição do aparelho | `supabase/migrations/20261127110201_driver_dispatch_journey.sql` |
| Mapa operacional e grafo de rotas cobrem 0,8 km de um bairro | `components/mobility/LocalRideMap.tsx`, `maps/` |
| Amplitude antes de profundidade: 88 de 224 migrações e 99 telas e painéis de corrida, 20 modalidades, nenhuma tela dedicada à viagem em andamento | `pages/mobilidade/`, `components/mobility/` |
| **Produção (20/12/2026):** 4 contas, 1 profissional em análise (nenhum aprovado), 1 pedido encerrado, 0 propostas, 0 atendimentos, 0 pagamentos, 0 motoristas, 0 corridas. Rede própria de corridas desligada; só o atalho para outros apps está ligado. Banco em dia com o código (224 migrações), plano gratuito sem cópia diária | consulta de leitura |
| **Ensaio (segundo projeto Supabase):** cerca de 190 migrações atrás do código, sem contas, em modo simulação. O modo simulação recusa GPS e aparelho reais; o modo real aceita, mas só cobra corrida pelo Asaas de produção | `ride_can_transmit` em `20261127000401_ride_telemetry.sql`; `supabase/functions/_runtime/ride-live.ts` |

**Leitura.** São dois problemas diferentes, e o plano trata os dois:

1. **Produto:** o leigo precisa de uma pergunta, poucas decisões e resposta imediata. Hoje recebe um formulário seguido de espera.
2. **Liquidez:** não há profissional aprovado nem motorista. Nenhuma tela resolve isso; exige recorte de lançamento, recrutamento e atos externos (empresa, parecer, credenciamento, seguro).

Como não há base instalada a proteger, simplificar de forma radical custa pouco agora e custará caro depois.

**Resultado pretendido.** (a) Um leigo pede um serviço em até 90 segundos na mediana, sem ajuda; (b) uma corrida segue a
sequência que o mundo aprendeu com o Uber (destino, preço fechado, um toque, busca ao vivo, carro no mapa, código,
pagamento no app, nota); (c) moeda, fuso, praça e provedor de pagamento viram parâmetro; para outro idioma ficam prontas
só as costuras (textos por tela nas telas novas), e traduzir é trabalho futuro; (d) existe um caminho medido, com portões
numéricos, do primeiro serviço pago até outra cidade e outro país.

## 2. Decisões

### 2.1 Tomadas por você em 20/12/2026

| Tema | Decisão |
|---|---|
| Corridas | Núcleo Uber em uma praça: construir agora o ciclo completo de uma corrida de carro comum, validar no ensaio e ligar quando credenciamento, seguro e contratos estiverem prontos. Sem motorista por perto, a mesma tela oferece outros apps. As 20 modalidades, família, empresa e frota ficam ocultas |
| Privacidade | Autorizados, com consentimento na tela e revisão do advogado antes da produção: carro no mapa desde o aceite; preço antes do login; link de viagem sem conta; valor e destino na oferta ao motorista |
| Orçamento | Por etapa, até cerca de R$ 300 por mês. R$ 0 nas primeiras fases; cada despesa nova é apresentada antes. Empresa e advogado ficam fora desse teto |
| Alcance | Qualidade mundial em uma zona de São Paulo, com portões numéricos para o próximo distrito, cidade e país |

### 2.2 Embutidas neste plano (ao aprovar, você aprova estas; todas são reversíveis por chave ou por decisão registrada)

| # | Tema | Decisão | Motivo |
|---|---|---|---|
| 1 | Superfície | Duas portas ("Preciso de um serviço", "Quero trabalhar") e um atalho de corrida; enquanto a rede própria estiver desligada, o atalho diz "Corrida por outros apps". Menu com no máximo 4 destinos. Plantões de equipe, Cuidado, extras de corrida, ensaio e protótipos saem do menu e continuam por link direto ou convite | O leigo decide entre 3 coisas, não entre 9 a 11 |
| 2 | Célula de lançamento | Diarista e passadeira em Vila Mariana, Saúde e Moema. Abre com 8 diaristas aprovadas, pelo menos 5 atendendo cada distrito e com dia livre na semana; passadeira abre com 5 aprovadas. Fora da célula, lista de espera, também para quem quer trabalhar: a tela diz que ainda não há pedidos, guarda nome, ocupação, bairro e celular, e não pede documento | As duas ocupações têm política conferida em `catalog/policies.json`; distritos vizinhos; pedido sem resposta queima o cliente |
| 3 | Pedido de serviço | Três decisões (o quê, onde, quando), conta só na hora de enviar, depois uma tela ao vivo. A busca entende frase leiga no próprio aparelho; a IA entra como segunda opinião, só para conta logada e com teto diário | Resolve a causa do abandono sem depender de IA paga |
| 4 | Serviço na hora | "Agendar agora com preço fechado" e "Chamar agora" ficam prontos atrás de chave e só ligam quando a célula tiver oferta medida e a pergunta A08 tiver resposta | Não prometer o que não há |
| 5 | Quem trabalha | Uma tela com 4 campos e 2 fotos. Verificação por etapas: identidade para entrar, antecedentes ou registro para liberar a ocupação, dados fiscais só antes do primeiro repasse. Data prevista de resposta na tela (previsão de 3 dias úteis, não promessa) | Hoje são 24 a 27 campos e espera sem prazo |
| 6 | Corrida | Uma tela guiada pelo estado; preço antes do login; um toque para pedir; Pix no app ao final; corrida com Pix em aberto bloqueia novo pedido; sem taxa de cancelamento no início; código de embarque de 6 dígitos mantido; gorjeta de R$ 5, 10 ou 15 (cada gorjeta é um Pix próprio, com tarifa de cerca de R$ 1,99) | Não mexe no motor de cobrança; no mercado o Pix costuma ser cobrado antes da viagem, o que fica como opção futura |
| 7 | Despacho | Pela posição do aparelho: uma oferta por vez, de 20 s, para até 6 motoristas em sequência (8 só com recusa rápida), num raio de 4 km. Aos 120 s, ou quando o passageiro escolhe outra saída, o pedido é cancelado; cada passageiro tem no máximo 1 pedido aberto e cada motorista, 1 oferta. A distância é calculada no próprio banco, sem instalar extensão de mapas; a extensão entra quando o volume pedir (gatilho escrito) | Uma zona com dezenas de motoristas não precisa de extensão nova; a conta fica em um lugar só e pode ser trocada depois |
| 8 | Motorista | Só no aplicativo nativo (Android primeiro, iPhone depois), um botão "Ficar online", navegação abre Waze ou Google Maps | GPS com a tela bloqueada não funciona de forma confiável no navegador |
| 9 | Privacidade | Cada um dos 4 itens autorizados tem chave própria, liga primeiro no ensaio e só vai à produção com resposta escrita do advogado. Em produção, ligar qualquer item ou o despacho por posição passa pela liberação do turno: um administrador propõe e outro aprova (DD132). O texto do aviso continua sem nome, preço e endereço | Se o parecer negar um item, os outros 3 seguem |
| 10 | Medição | Início e fim de cada passo, sem identificar a pessoa, com parágrafo novo no texto de privacidade. Rodadas com 5 leigos a cada 2 semanas, pelo protocolo da seção 9 | Sem medir não se sabe onde o leigo para |
| 11 | Avisos | Ordem: aviso no aparelho, WhatsApp, e-mail, com queda automática entre canais. Começa com aviso no navegador e e-mail (R$ 0) | Hoje, sem credencial, o aviso é descartado e ninguém fica sabendo |
| 12 | Publicação | Toda tela nova chega com link de prévia e capturas a 390 e 360 px. Publicar vira 1 botão. As 2 aprovações continuam | Você aprova por imagem, no celular, sem ler código |
| 13 | Cópia do banco | Plano pago do Supabase e restauração ensaiada antes da primeira cobrança real; cópia extra feita à mão por você, nunca em artefato do GitHub (DD144) | Único gasto que protege dinheiro de terceiros |
| 14 | Segunda pessoa | Nomear 1 pessoa de confiança como segunda aprovadora, suplente de plantão e analista de cadastros. A regra de quatro olhos não é afrouxada | Sem ela, nenhuma mudança ao vivo de corrida pode ser aprovada (DD132) |
| 15 | Leitura | Telas novas nascem com letra de 16 px e botão principal de 48 px. "Letras e botões maiores" fica disponível para quem quiser | O padrão precisa ser o simples |
| 16 | Monetização | 10% sobre cada serviço concluído, inclusive recorrente (D14, já no código), sem mensalidade. A comissão segue desligada até os portões da seção 4 de `docs/DECISOES.md`; antes de ligá-la, você decide a taxa da recorrência (10%, menos ou nada) | Registrar o que o código faz e tornar a recorrência uma decisão consciente |
| 17 | Mundo | Fora de São Paulo, só serviços. Corrida própria fora de São Paulo não entra. Ordem: distrito, cidade, país, sempre por portão | Corrida exige licença, seguro e plantão por cidade |
| 18 | Endereço e mapa na corrida | A busca consulta o fornecedor de endereços ao digitar; posição e pino viram nome de rua; visitante busca endereço e abre outro app sem conta; o mapa abre sozinho a partir da segunda visita. Cada ajuste tem chave própria no servidor, liga primeiro no ensaio e vai à produção só com resposta escrita do advogado. Até lá vale a regra de hoje (busca externa só após toque e com conta) | Mudanças de privacidade fora dos 4 itens autorizados |
| 19 | Ajuda humana | Um número de WhatsApp só do Work Easy, atendido por você (e pela segunda pessoa) em dias úteis, no horário mostrado na tela. Fora do horário, a tela diz quando responde e oferece a lista de espera | Promessa que cabe nas suas horas; o SAC vai ao advogado (A04) |
| 20 | Padrões até você decidir | Atalhos da Home e da porta de trabalho só com as ocupações da célula. Cadastro analisado em até 3 dias úteis, com alerta de atraso. Tarifa de corrida muda só com 2 aprovadores. Turno do motorista criado pelo botão, salvo exigência do órgão municipal | Destrava os pacotes sem esperar resposta |
| 21 | Login | Só e-mail até o portão da Fase 2, com o passo de entrar medido à parte em cada rodada. Se menos de 4 de 5 passarem sozinhos, você recebe, antes de abrir a demanda da Fase 4, duas saídas com custo: código por celular (o envio por SMS já existe em `services/auth.ts`; falta contratar o provedor) e "Entrar com Google" | É onde o leigo mais para |
| 22 | Pagamento do serviço | Antes de começar, como hoje. Quem trabalha só vê "Começar" depois do Pix pago. Antes de pagar, a cliente lê em 2 frases para quem vai o dinheiro e como pedir de volta; "Tive um problema" existe também entre o pagamento e a conclusão e abre a ajuda humana com o número do pedido | Motor intacto; pagar depois vira pacote à parte, se você quiser |

## 3. Regras de desenho

1. **Uma pergunta por tela, no máximo três decisões antes do resultado.**
2. **Tela ao vivo no lugar de formulário e espera.** Toda espera diz o que está acontecendo, quando muda e como falar com uma pessoa.
3. **Subtrair antes de somar.** O que não é caminho principal sai do menu; nada é apagado do banco.
4. **Motor intacto.** As funções de pedido, proposta, pagamento e despacho não são reescritas. Regra nova entra em migração nova, por função nova ou versão nova. Migração já publicada nunca é editada.
5. **Tela nova ao lado da antiga, atrás de uma chave por jornada.** A fase avança quando 4 de 5 leigos da rodada mais recente concluem a tarefa sem ajuda. A jornada vira padrão (`on`), com a sua aprovação, quando 8 de 10, somados em duas rodadas seguidas, concluem sem ajuda. **Mudou em 25/12/2026 (DD237):** o dono mandou ligar as quatro jornadas para todos sem esperar as rodadas, que continuam para corrigir. A tela antiga sai 2 semanas depois, sem regressão, com a tabela "teste antigo, teste novo ou aposentado". **Mudou em 30/12/2026 (DD250):** o dono pediu o fim do plano, e ela saiu antes disso. A nota SUS acompanha a tendência (alvo de 68 nas primeiras rodadas, 75 a partir da terceira) e, sozinha, não trava portão.
6. **Um mecanismo de chaves, não uma chave por pacote.** Uma chave de interface por jornada (cliente, trabalho, corrida, motorista) e poucas chaves de regra no servidor. Tudo aparece na tela "O que está ligado", inclusive os sinais da corrida (`location_enabled`, `push_enabled`), que ganham função administrativa auditada.
7. **Honestidade.** Sem promessa que o sistema não cumpre (`test/claims-guard.test.ts` continua valendo). Sem rede, a tela diz e oferece saída.
8. **Pronto para o mundo sem lançar fora.** Moeda, fuso, praça e provedor de pagamento viram parâmetro com padrão São Paulo; idioma fica preparado só nas telas novas (textos em módulo por tela), sem tradução.
9. **Limites que já existem continuam** (medidas de 29/11/2026): CSS até 16 kB (sobram 0,3), carga inicial até 190 kB (usados 182,3), total de scripts até 600 kB (562,3), tela sob demanda até 15 kB, grupo de corrida até 300 kB (258,4); alvo de toque de 44 px; barra inferior com até 4 itens; Home sem ler a posição do aparelho; publicação manual a partir de `main`; CSP estrita.

## 4. Experiência-alvo

| Jornada | Hoje | Depois (meta medida) |
|---|---|---|
| Achar o serviço | Precisa do nome da profissão; 3 de 20 frases criadas pela equipe acertam | 18 de 20 frases ditas por leigos na rodada zero, guardadas antes de qualquer ajuste, trazem o serviço certo entre os 3 primeiros; sem resultado, a tela mostra a lista, a corrida e falar com uma pessoa (fora do horário, diz quando alguém responde) |
| Pedir | 15 a 19 toques, login no fim, rascunho se perde | Até 8 toques; mediana de até 90 s da Home ao envio para quem tem conta e de até 3 min na primeira vez, com a criação da conta (proposta); pelo atalho, sem digitar nenhuma letra; rascunho guardado por 24 h |
| Esperar resposta | "Propostas recebidas (0)", sem atualização | Mudança aparece em até 3 s sem tocar (20 s se o canal cair); cartão de quem respondeu com primeiro nome, bairro, o que a equipe conferiu e quando; reavisar e saída humana |
| Agendar, pagar e avaliar | Telas separadas, endereço por texto livre | Horários reais; Pix antes de começar, na mesma tela, com confirmação automática; "Tive um problema" até concluir; concluir, avaliar e "Chamar de novo" em uma tela |
| Cadastro de quem trabalha | 24 a 27 campos, sem prazo, sem aviso | 6 entradas (sem contar login e termos); data prevista de resposta; aviso de aprovado, devolvido e ocupação liberada |
| Área de trabalho | 10 abas | 4 abas (Início, Pedidos, Agenda, Ganhos) e "Mais"; pedido novo aceito em 1 toque; "Começar" só depois do Pix pago |
| Pedir corrida (no ensaio até a Fase 5) | 7 toques e 2 campos digitados; preço depois de "Medir trajeto" | Até 3 toques com endereço salvo (o login vem depois do preço e não entra na conta); preço fechado antes do login |
| Esperar o carro (no ensaio até a Fase 5) | Consulta a cada 15 a 30 s; carro só depois do embarque; previsão digitada | Oferta ao motorista em até 3 s na metade das vezes e em até 6 s em 9 de 10, com o app em segundo plano; aceite visível em até 2 s em 19 de 20 (5 s se o canal cair); carro no mapa desde o aceite; previsão calculada |
| Pagar e avaliar a corrida (no ensaio até a Fase 5) | Fora do fluxo | Pix no app ao final, estrelas, gorjeta e recibo em uma tela |
| Motorista (no ensaio até a Fase 5) | Turno e área declarados, várias telas | Um botão "Ficar online"; oferta em tela cheia com o app aberto; com a tela bloqueada, aviso com som que abre a oferta em 1 toque; navegação em 1 toque; ganhos de hoje e da semana |
| Ser avisado | Um canal; sem credencial o aviso é descartado | Enviado em até 10 s em 19 de 20 envios, e a rodada confere se chegou e foi visto; queda automática entre canais; 1 toque abre o item certo. No iPhone, o aviso no aparelho exige o site instalado na tela de início; sem isso, vai por e-mail |
| Entender um erro | 53 mensagens com jargão, sem botão | Até 20 palavras, com o que fazer e 1 botão da próxima ação |
| Ler e tocar | Letras de 9 a 14 px em vários pontos | 16 px e botão principal de 48 px nas telas novas, testados a 360 px e com a letra do sistema em 130%; opção de 20 px e 60 px |
| Rotina do dono | SQL manual diário, sem prévia, 2 disparos para publicar | Tela "Hoje", e-mail só com ocorrência, prévia com capturas, 1 botão de publicar (depois de FD-11) |

## 5. Fases e portões

Três faixas andam em paralelo: **A** (leigo e serviços), **B** (corrida, no ensaio) e **C** (atos que só você faz).
A faixa B usa no máximo metade da capacidade até a Fase 2 fechar. São 88 pacotes do tamanho de um PR (18 pequenos,
59 médios, 11 grandes), no Apêndice A. O que governa o prazo é a sua disponibilidade (seção 7), não a escrita do código.

| Fase | Quando | Objetivo | Pacotes | Portão de saída |
|---|---|---|---|---|
| **0. Chão firme** | Semanas 1 e 2 (pode fechar até 2 semanas depois, por causa das festas) | Medir, mostrar antes de publicar e ter onde ensaiar | LO-01, LO-03, LO-04, LO-09, FD-01, FD-02, FD-03, FD-04, EN-01, EN-02 | Prévia abre no seu celular; 5 jornadas com 20 capturas ou mais; ensaio com as 224 migrações, contas de teste e roteador; uma corrida de teste percorre todos os estados na tela antiga do ensaio; uma pessoa de fora da equipe entra na prévia com o código por e-mail; rodada zero registrada, com as 20 frases guardadas |
| **1. Simples à vista** | Semanas 3 a 5 | Tirar da frente o que confunde, sem motor novo | FD-05, FD-06, FD-09, SC-01, SC-02, SC-03, SC-03b, SC-04, QT-01, CP-01, CP-02, CP-03, LO-02, LO-05, LO-06, LO-07 | 4 de 5 leigos acertam o primeiro toque na Home; 18 das 20 frases guardadas acertam entre os 3 primeiros; menu com até 4 destinos; `/corridas` diz a verdade quando não há rede e oferece "Avise-me" e outros apps; um pedido de teste em produção gera aviso entregue em até 2 minutos |
| **2. Duas portas completas** | Semanas 6 a 10 | Pedir, esperar, agendar, pagar e avaliar; cadastrar-se e trabalhar; pedir corrida em um toque no ensaio | A: SC-05 a SC-10, QT-02 a QT-11, FD-07, FD-10, FD-11, FD-12. B: CP-04 a CP-07, DM-01, DM-02, DM-09 | 4 de 5 leigos concluem cada uma das 5 tarefas; pedido em até 8 toques, com mediana de até 3 min na primeira vez e de até 90 s no segundo pedido; cadastro com 6 entradas; no ensaio, aviso em até 10 s em 19 de 20 envios e aviso real por e-mail e no aparelho recebido; corrida pedida em 1 toque com preço antes do login (despacho atual); GPS e aviso com tela bloqueada provados no Android de ensaio |
| **3. Corrida viva no ensaio** | Semanas 9 a 16 | Ciclo completo com 2 aparelhos de verdade | DM-03 a DM-08, DM-10 a DM-14, CP-08 a CP-12, LO-12, LO-13, QT-13 | No ensaio, em pelo menos 20 corridas com 2 aparelhos: oferta e aceite nas metas da seção 4, carro no mapa, código, viagem e nota. Na pilha local, em simulação: Pix e gorjeta da corrida, as 10 disputas da seção 9 sem oferta dupla e teste de carga registrado |
| **4. Primeiro dinheiro real em serviços** | Ritmo do dono; partida prevista entre as semanas 8 e 12 | Célula com oferta, primeiro serviço pago e avaliado; telas antigas retiradas | LO-08, FD-08, FD-13, LO-10, LO-11, QT-12, SC-11, SC-12, SC-13, FD-14, SC-14, QT-14, CP-13 | **Partida:** 8 diaristas aprovadas (5 por distrito); CNPJ; textos em vigor, ou decisão sua registrada de começar antes do parecer com a comissão desligada; resposta escrita a A01, A02, A08 e A12, ou decisão sua registrada assumindo o risco; conta de pagamento de produção aberta e homologação do Asaas pedida, com prazo por escrito; devolução ensaiada 1 vez; véspera do pagamento concluída. **Ciclo:** primeiro serviço pago e avaliado em até 6 semanas; 20 pagos em até 10 semanas, com disputas abaixo de 10%; 8 pedidos válidos por semana; 70% dos pedidos com proposta em 2 h (mínimo de 30); 80% dos serviços concluídos pagos no app |
| **5. Ligar a corrida em uma praça** | Depois dos atos A1 a A7; sem data prometida | Primeira corrida real e piloto de 4 semanas | LO-14, LO-15, LO-16; atos A1 a A7 e A9 | Aprovação publicada no Diário Oficial; 7 de 7 atos com evidência; selo de acessibilidade da versão nova; 2 pessoas no plantão; 15 motoristas aprovados e 5 online por janela, medidos em 1 a 2 semanas com motoristas online e sem passageiros; piloto com até 100 pessoas, teto aprovado, pontualidade de 90% e suporte em até 15 min. **Para ampliar:** 80% dos pedidos atendidos, espera mediana de até 8 min, cancelamento após o aceite de até 10%, 0 incidente crítico por 4 semanas |
| **6. Expansão por portão** | Quando os números abrirem | Novo distrito, cidade, país | Distrito: chaves e dados. Cidade: pacote de dados (bairros, páginas, termos de busca, índice de endereços). País: pacotes novos de idioma, segundo provedor de pagamento, regras de data e textos legais (cerca de 4 só em fundações) | **Distrito:** 2 semanas seguidas com 70% de proposta em 2 h, 8 pedidos por semana e 5 aprovados no distrito novo. **Cidade:** 3 distritos verdes por 8 semanas, 200 serviços pagos, recompra de 30%, comissão ligada e conciliada, disputas abaixo de 5%, 80% dos pagos sem toque do operador. **País:** 2 cidades por 3 meses, 1.000 serviços pagos por mês, comissão cobrindo o custo fixo por 3 meses, segunda moeda testada no ensaio, parecer local |

**O que o público vê.** No fim da Fase 1, as chaves `surface_*` ligam em produção (plantões, extras de corrida, ensaio e
protótipos somem do menu de todos) e as páginas públicas mudam (QT-01, SC-03b). Cada jornada nova fica em `opt_in` (só
quem abre o link com `?ui=nova`: você, os testadores e quem recebe o kit de campo) até cumprir a regra 5; aí vai a `on`,
com a sua aprovação. A tela antiga só é retirada (SC-14, QT-14, CP-13) depois de 2 semanas em `on` sem regressão. **Feito em 30/12/2026, a pedido do dono (DD250); a chave e o parâmetro saíram junto.**
**Desde 25/12/2026 (DD237)** as quatro jornadas vão a `on` de uma vez, por decisão do dono.

**Ponto de controle (semana 10, depois a cada 4 semanas).** Você decide por escrito: segue, reduz ou pausa a faixa B.
Recomendo pausar se faltar qualquer um destes: CNPJ, pedido de credenciamento aceito para análise, cotação de seguro com
valor, segunda pessoa nomeada; ou se a célula tiver menos de 8 aprovadas; ou se as suas horas passarem de 8 por semana.
A Fase 3 termina de qualquer forma; a pausa vale para CP-13, LO-14, o ensaio semanal e os gastos dos atos A2 a A7. Sem
empresa, a Fase 4 também não parte.

**Receita (hipóteses, nada medido).** R$ 0 até a comissão ligar. Depois, cerca de R$ 15 líquidos por serviço de R$ 200;
os custos fixos (seção 8) se pagam com 20 a 80 serviços pagos por mês.

## 6. Como o código muda

Leitura opcional para você; serve a quem escreve o código. Cada pacote tem ficha própria em `docs/operacao/plano/` (LO-01).

### 6.1 Fundações (FD, EN)

- **Chaves.** Escolha por aparelho no padrão de `lib/theme.ts` (guardada no aparelho; `?ui=nova`); chave global `ui_journeys` em `platform_settings` (uma entrada por jornada: `off`, `opt_in`, `on`), lida por `loadPublicSettings` (`config/features.ts`), com `parseSettings` aceitando esse mapa. Chaves relidas ao voltar ao primeiro plano e a cada 5 minutos; o último valor fica no aparelho; com a jornada em `on`, a tela espera a chave por até 300 ms antes de desenhar; o padrão no código muda no PR de retirada da tela antiga. Chaves de superfície `surface_*` aplicadas em `components/navItems.ts`. Edição por `components/admin/settingDefs.ts` e `admin_set_setting`.
- **Textos.** Módulo por tela em `copy/<área>/<tela>.ts`; `copy/glossario.ts`; `test/copy-guard.test.ts` no molde de `test/claims-guard.test.ts`; `ERROR_ACTIONS` ao lado de `ERROR_MESSAGES` em `lib/errors.ts`; botão de ação em `components/ErrorAlert.tsx`.
- **Kit.** `components/ui/{BottomSheet,StepFlow,ActionBar,Chips,Tabs,LargeChoice,Select,Loading}.tsx` só com classes que já estão no pacote; `lib/uiSize.ts` para "Letras e botões maiores"; foco preso com `lib/useFocusTrap.ts`.
- **Medição.** `lib/journey.ts` e RPC `track_journey_step` (molde: `report_client_error`, mas com teto próprio e contagem do que foi descartado; o molde descarta em silêncio acima de 300 por hora), tabela `private.journey_events` sem identificador de pessoa; funil em `components/admin/DailyFunnel.tsx`.
- **Ao vivo.** `public.user_inbox` (molde: `ride_driver_inbox`), `lib/liveInbox.ts` e `lib/useLiveReload.ts`: o canal só diz "recarregue"; a tela relê pela mesma função protegida.
- **Avisos.** Nova versão de `private.notify` com lista de canais; `supabase/functions/notify-dispatch/handler.ts` avança ao próximo canal; link direto em `_shared/notifications.ts`; aviso no aparelho por `_shared/push.ts` (extraído de `supabase/functions/ride-alerts/providers.ts`) e `_shared/web-push.ts`; `private.user_devices`; `components/InstallCard.tsx`.
- **Ver antes de publicar.** `scripts/journeys/run.mjs` (Playwright fora do pacote, versão fixada no workflow) a 390 x 844 e 360 x 640, modos `--mock` e `--base`; `.github/workflows/journeys.yml`, `preview-web.yml` e `publicar.yml` (não confundir com `web-release.yml`, dos pacotes nativos), todos com disparo manual; `deploy-supabase.yml` e `deploy-web.yml` ganham `workflow_call`.
- **Ordem de promoção.** PR com CI verde e revisão independente entra em `main` com a tela atrás da chave. Tela sem migração ganha prévia do próprio PR; com migração, vai ao ensaio no lote semanal (o workflow do ensaio aplica banco e funções de `main`) e você aprova pela prévia antes de a chave mudar em produção. O ensaio nunca recebe migração de branch; PR com migração entra um por vez. `publicar.yml` publica em produção.
- **Operação.** `pages/admin/Ligado.tsx` ("O que está ligado"), alertas de validade, função administrativa auditada para `location_enabled` e `push_enabled` de `private.ride_signal_settings` (hoje só por SQL), roteiro de cópia manual e ensaio de restauração (DD144).
- **Mundo.** `lib/market.ts`, `formatMoney` em `lib/money.ts` (com `formatCents` como apelido), fuso por parâmetro em `lib/timezone.ts` e teste que proíbe fuso literal em migração nova (FD-05); `public.markets`, `market_id` e `currency` com padrão São Paulo (FD-08; até lá, QT-03 lê requisitos de `private.occupation_missing_steps`); porta de pagamento em `supabase/functions/_shared/payment-provider/contract.ts`, no molde de `_shared/ride-providers/contract.ts`, com `asaas-client.ts` como primeiro adaptador.
- **Ensaio (EN-01).** Reconstruir do zero o segundo projeto Supabase (não tem contas) com todas as migrações, o catálogo e as funções de `main`, por workflow manual ligado ao ambiente `ensaio` do GitHub, nunca com segredo de produção. Configuração: `APP_ENV` de não produção (serviços pagam pelo Asaas Sandbox, `supabase/functions/_shared/config.ts`); cadastro público fechado e lista de e-mails autorizados; remetente de e-mail próprio para o código de login (o remetente padrão do Supabase só entrega à equipe). Depois, `private.prepare_ride_live_deployment()` (`supabase/ops/prepare-live-mobility.sql`) passa ao modo real, e o roteiro versionado `supabase/ops/ensaio-janela.sql`, derivado de `supabase/tests/database/149_ride_live_flow.test.sql` e rodado pelo mesmo workflow (nunca à mão), abre por 30 dias: chaves da rede, área autorizada, matriz e rota, tarifa, políticas de recibo e dossiê, piloto com teto, plantão com 2 contas administrativas de teste, canal de suporte, sinais, 2 motoristas com dossiê aprovado e 2 passageiros. O roteiro grava direto no banco (o console recusa referências de teste) e aborta se detectar o projeto de produção. Como o modo real só cobra corrida pelo Asaas de produção, o ensaio prova a corrida do pedido à nota; Pix, gorjeta, disputas e carga são provados na pilha local em simulação. Roteiro em `docs/operacao/32-ambiente-de-ensaio.md`, adaptado de `docs/operacao/18-pacote-de-ativacao.md` (2 aparelhos e navegador do plantão; iPhone fica para o ato A5).
- **Roteador (EN-02).** `_shared/ride-router.ts` (interface com adaptadores, a partir de `_shared/ride-osrm.ts`) com adaptador para uma API de rotas hospedada com franquia gratuita, reserva no OSRM por `OSRM_URL` e chave do geocodificador no ensaio, antes de CP-04. DM-07 soma depois a reserva automática e a ordenação por tempo de rota.

### 6.2 Serviços, quem precisa (SC)

- **Reusar:** `supabase/functions/_shared/assist.ts` (`rankOccupations`), `scripts/occupation-search-validation.ts`, `lib/rideEntry.ts` (abre `/corridas`; reconhecer o termo de transporte é novo, em `catalog/intents.json`, e a frase não vai como destino), `pages/cliente/concierge.ts` (`conciergeLink`), `components/pro/PixBox.tsx`, `services/payments.ts` (`createCharge`), `components/cliente/{BookingTimeline,PaymentPanel,ReviewPanel,PilotWaitlist}.tsx`, `private.shares_contact`, `waitlist_entries` e as funções atuais de pedido, proposta e atendimento.
- **Alterar:** `components/navItems.ts`, `components/Navbar.tsx`, `components/BottomNav.tsx`, `pages/cliente/routes.tsx`, `pages/conta/Entrar.tsx`, `pages/conta/Conta.tsx`, `components/seo/Prose.tsx` e `catalog/prose.mjs` (SC-03b).
- **Criar:** `pages/cliente/MeusServicos.tsx`, `catalog/intents.json`, `catalog/lexicalSearch.ts`, `components/catalog/SearchFallback.tsx`, `pages/HomeSimples.tsx`, `pages/cliente/PedidoGuiado.tsx`, `components/cliente/{RequestLiveStatus,SlotPicker,ContactBlock,BookingAddressSheet,FinishAndReview,TrustCard}.tsx`.
- **Banco (migrações novas):** `requests.wanted_day` e `wanted_period`, `neighborhoods.lat` e `lng`, `request_live_status`, `renotify_request`, `booking_addresses`, `city_interest` e `city_waitlist`, `featured_occupations`, `services.instant_booking` com `instant_options` e `book_instant`, `request_offers` com `call_now` e `accept_request_offer`, `search_misses`.

### 6.3 Serviços, quem trabalha (QT)

- **Reusar:** `platform/files.ts` (`captureFile`), `components/pro/AcceptBooking.tsx`, `submit_provider_for_review`, `private.occupation_missing_steps`, `private.notify`, `admin_provider_queue`, `asaas-onboard`, `waitlist_entries` (lista de espera de quem trabalha, sem documento).
- **Alterar:** `pages/pro/routes.tsx`, `components/pro/ProNav.tsx`, `pages/pro/Pedidos.tsx`, `pages/admin/Prestadores.tsx`.
- **Criar:** `components/captacao/WorkDoor.tsx`, `pages/pro/CadastroRapido.tsx`, `utils/occupationMatch.ts`, `components/pro/{DocumentCapture,BackgroundCheckGuide,NextStepCard,OfferCard,ReceivingWizard}.tsx`, `pages/pro/Mais.tsx`, `pages/pro/Ganhos.tsx`, `pages/mobilidade/DriverWaitlist.tsx`.
- **Banco (migrações novas):** `start_provider` (gera o endereço do perfil no servidor), `private.verification_stage`, `provider_documents.part`, nova versão de `submit_provider_for_review`, `providers.submitted_at` e `review_due_at`, `private.add_business_days` (data prevista, não promessa), visão `admin_provider_queue_v2`, `provider_payouts` e a função `provider-payout`, `driver_waitlist_entries`.

### 6.4 Corrida, passageiro (CP)

- **Ideia central:** uma tela (`pages/mobilidade/RideScreen.tsx`) cujo estado vem do servidor (`rideScreenState.ts`), com mapa e folha inferior. Duas funções novas embrulham o motor atual: `ride-estimate` (sem gravação, visível ao visitante) e `ride-request` (um toque; encadeia `ride_prepare_route`, medição, `ride_choose_class`, `ride_quote` e `ride_consent`, com chave de idempotência). A tela antiga e seus 120 testes ficam intactos até CP-13.
- **Reusar:** `components/mobility/RideCityMap.tsx`, `lib/rideStreetIndex.ts`, `services/rideLocalMap.ts` (`reverseWorldPlace`), `platform/rideApps.ts` e `services/rideExternal.ts` (outros apps), `supabase/functions/ride-geocode`, `supabase/functions/ride-route-measure`, `private.ride_class_list` (mesma tarifa, com teste de paridade), `ride_issue_pin`, `ride_progress`, `emit_ride_notice` (avisos de aceite, chegada e fim, na ordem de canais de FD-09), `components/pro/PixBox.tsx`.
- **Criar:** `components/address/AddressSearch.tsx`, `components/mobility/screen/*` (um componente por estado), `services/ridePositionFeed.ts` (interface de posição: consulta a cada 4 s primeiro; o canal privado de DM-06 entra como segundo transporte, sem interface nova), `supabase/functions/ride-estimate`, `supabase/functions/ride-request`.
- **Banco (migrações novas):** `public.ride_estimate_options`, `private.ride_public_usage` e `ride_public_gate` (limite para visitante), `private.ride_area_interest` e `ride_notify_me`, `ride_accept_notice`, `public.ride_trip_view` (lê por `ride_progress`), `private.ride_share_links` com `ride_share_link` e `ride_public_progress`, bloqueio de novo pedido com Pix em aberto.

### 6.5 Corrida, motorista, despacho e mapa (DM)

- **Ideia central:** o motor fica; troca-se a fonte de candidatos nas duas costuras que já existem: `private.ride_approach_plan` (oferta e aceite) e `private.ride_capacity_candidates` (estimativa, escolha de classe e cotação; `20261129191320_van_approach_calendar.sql`). Por praça, `private.ride_market_dispatch`: sem linha, vale o despacho por área de hoje; `proximity` usa a posição do aparelho.
- **Posição:** `private.ride_driver_positions` (1 linha por motorista), RPCs `driver_go_online`, `driver_heartbeat` (4 a 5 s em viagem, 10 a 15 s livre) e `driver_go_offline`; sem batimento há mais de 45 s, não recebe oferta. Consentimento em `private.ride_location_consents`. Sem PostGIS: toda conta de distância fica em 3 funções novas (`ride_nearby_drivers`, `ride_point_area`, `ride_route_progress`) e um teste proíbe conta de distância fora delas. Gatilho para PostGIS, escrito em DM-01: mais de 300 motoristas online na praça, busca com p95 acima de 50 ms ou segunda praça (números a confirmar no teste de carga).
- **Despacho:** `private.dispatch_ride_leg` recriada em migração nova, mudando a fonte de candidatos, a duração da oferta e o fim da busca (cancela aos 120 s, sob a trava do trecho), e somando 1 oferta aberta por motorista; a versão por proximidade de `ride_approach_plan` mantém as checagens de agenda e a janela `driver_slot`; tarefa de 5 s reabre oferta expirada (conferir no ensaio o agendador com intervalo em segundos); máquina de estados intacta. pgTAP: em praça `proximity` sem matriz, `ride_choose_class` e `ride_quote` passam com 1 motorista online por perto e recusam sem nenhum. Disputas em `scripts/test-ride-proximity-races.mjs`, na pilha local.
- **Aplicativo do motorista:** `pages/motorista/{DriveMode,OfferScreen,Earnings,Signup}.tsx`, `platform/driverPresence.ts` (usa `@capacitor-community/background-geolocation`), `platform/driverPush.ts`, `platform/driverNav.ts`; `ride_driver_statement` reusada para os ganhos; workflow manual que gera o APK apontado para o ensaio (DM-02). Oferta em tela cheia só com o app aberto; com a tela bloqueada, aviso com som que abre a oferta (a loja do Google retira a permissão de tela cheia de apps que não são de chamada ou alarme).
- **Ao vivo:** DM-06 é o único dono da regra: uma migração recria `public.ride_can_transmit` e `public.ride_progress` com "desde o aceite", por praça e desligada por padrão. Canal privado por corrida publicado pelo servidor (`private.ride_live_publish`), leitura autorizada por `public.ride_live_can_read`, `platform/rideLive.ts` e `lib/useRideLive.ts`.
- **Rota, previsão e preço:** função `ride-live-route`, calibração por amostras; o fator por faixa de hora também corrige o tempo usado no preço; previsto contra real medido por corrida (DM-08).
- **Mapa:** um só renderizador (`RideCityMap.tsx`) com arquivo PMTiles da região metropolitana (`maps/metro.sh`); 1 endereço novo na CSP.
- **Regras e administração:** `pages/admin/RideTariffs.tsx` com `admin_schedule_ride_tariff` (2 aprovadores); `private.ride_cancellation_rules`; `scripts/ride-load-test.mjs` e gatilhos de escala em `docs/operacao/31-despacho-por-posicao-e-escala.md`.

### 6.6 Lançamento e operação (LO)

- **Documentos:** `docs/DECISOES.md` (D18 em diante e DD152 em diante), `docs/ESTADO.md` (1 página: etapa, portões, próximos 3 atos, gasto do mês, horas da semana), este plano em `docs/operacao/26-plano-leigo-corrida-mundo.md` e as fichas em `docs/operacao/plano/`, `27-teste-com-leigos.md`, `28-kit-de-campo.md`, `29-copia-e-restauracao.md`, `30-papel-da-segunda-pessoa.md`, `31-despacho-por-posicao-e-escala.md`, `32-ambiente-de-ensaio.md`.
- **Admin:** `pages/admin/Hoje.tsx` (até 8 contadores, 1 toque por pendência), menu em grupos em `pages/admin/AdminLayout.tsx`, `components/admin/GateBoard.tsx` (placar dos portões), distritos marcáveis em `components/admin/LaunchSettings.tsx` (grava `pilot_neighborhoods`).
- **Banco (migrações novas):** `private.ops_daily_digest` com tarefa `workeasy-ops-daily` (reusa `private.alert_admins`), `admin_today`, `admin_liquidity_gates` (agrega `product_events`), `providers.signup_source`.
- **Jurídico:** `docs/juridico/15-pacote-enxuto-para-parecer.md` com 15 perguntas: A01, A02, A03, A04, A05, A06, A08, A11, A12 e A27 de `docs/juridico/00-pacote-para-advogado.md`; os 4 itens de privacidade da corrida e os ajustes de endereço (decisões 9 e 18); termo do motorista com 10% e desenho neutro quanto a vínculo; quatro olhos com 2 administradores (DD132); riscos de D17 assumidos sem parecer; cadastro fiscal só antes do repasse. Depois: `docs/juridico/06`, `07` e `11` e `content/legal/privacidade.md`.

## 7. Trilha do dono (o que só você pode fazer)

**Premissa e regra de horas.** 6 a 8 horas por semana nas Fases 0 a 3; 8 a 10 durante o ciclo da Fase 4, quando o ensaio
da corrida e as rodadas param ou passam à segunda pessoa. Você anota as horas da semana em `docs/ESTADO.md`. Acima de 8
horas por 2 semanas: para primeiro o ensaio da corrida, depois as rodadas, depois o segundo e o terceiro distritos; nenhuma
abertura nova até voltar a 8. Abaixo de 6 horas, a célula cai para 1 distrito e 1 ocupação e os prazos dobram. Atos com
terceiros (contador, advogado, órgão municipal, seguradora) contam a partir de 04/01/2027.

| Fase | Horas por semana (estimativa) | O que pesa |
|---|---|---|
| 0 | 5 a 6 | Atos da semana 1, ensaio, segredos |
| 1 e 2 | 7 a 8,5 | Campo (4 a 5), rodadas (cerca de 2), prévias (1 a 1,5) |
| 3 | 6 a 7 | Ensaio da corrida (1), campo de manutenção |
| 4 (ciclo) | 8 a 10 | Ciclo assistido, demanda, ajuda humana (cerca de 20 min por dia) |

**Perguntas que só você responde**

| Pergunta | Até | Padrão se não houver resposta |
|---|---|---|
| Número e horário da ajuda humana | Semana 2 | Dias úteis, horário comercial; a tela diz quando responde |
| Qual certidão de antecedentes aceitar (federal, estadual ou as duas) | Semana 2 | As duas, emitidas pela internet; base legal na pergunta A12 |
| Repositório público ou privado | Antes de LO-01 | Segue público, como hoje (ver premissa na seção 8) |
| Compra ou empréstimo de um Android de entrada (cerca de R$ 700) | Rodada zero | Usar um aparelho emprestado |
| Taxa da comissão na recorrência | Antes de ligar a comissão | 10% em todo serviço (D14) |
| Quem cobre o motorista se o passageiro não pagar o Pix; se a hora do motorista "online sem passageiros" sai do teto do piloto | Antes da Fase 5 | Sem padrão: bloqueia a Fase 5 |

| Quando | Ato | Horas | Custo |
|---|---|---|---|
| Semana 1 | Ler e aceitar as decisões (LO-01) e responder às perguntas acima | 2 | R$ 0 |
| Semana 1 | Empresa: abrir a pessoa jurídica separada da Pulso Vital, como já registrado (`docs/DECISOES.md`, seção 8, item 3); contador e advogado confirmam tipo, atividade e regime | 2 | R$ 1 mil a 5 mil para abrir, sem cotação; custo mensal na seção 8 (fora do teto) |
| Semana 1 | Advogado: contratar e enviar o pacote de 15 perguntas (LO-03) | 1 | R$ 4 mil a 20 mil, sem cotação (fora do teto) |
| Semana 1 | Marca e domínio: buscar "WorkEasy" no INPI (classes 9, 35 e 42), confirmar o titular de `workeasy.com.br` e depositar a marca se estiver livre | 1 | R$ 440 a 880 por classe (fora do teto) |
| Semana 1 | Enviar as minutas ao órgão municipal (CMUV), ao provedor de pagamento e à seguradora; as que exigem CNPJ saem quando ele existir | 1 | R$ 0 |
| Semanas 1 e 2 | Definir a ajuda humana (número só do Work Easy, quem responde, horário) | 0,5 | R$ 0 |
| Semanas 1 e 2 | Conversar com a pessoa que será segunda aprovadora, suplente e analista | 1 | Remuneração a definir |
| Semanas 1 e 2 | Ensaio: criar o ambiente `ensaio` no GitHub, autorizar a reconstrução e criar as contas gratuitas do roteador e geocodificador, do envio de e-mail do ensaio e do Asaas Sandbox (roteiro de 1 página) | 1 | R$ 0 |
| Semanas 1 e 2 | Avisos: gravar no cofre do banco as 2 entradas do despachante (`notify_dispatch_url`, `cron_secret`) e a credencial de e-mail, e gerar o par de chaves do aviso no navegador, publicando com as opções do workflow (roteiro de 1 página) | 1 | R$ 0 |
| Primeira semana útil de janeiro | Rodada zero com 5 leigos, depois de EN-01 e FD-02 (nunca pacientes nem equipe da clínica) | 4 | R$ 0 |
| A cada 2 semanas | Rodada com 5 leigos (porteiros, comércio e vizinhos da célula); a segunda pessoa pode conduzir | 3 a 4, com a busca de pessoas | Agradecimento simples a definir |
| Toda semana | Ver as prévias no celular e publicar, em 1 lote (2 disparos até FD-11; depois, 1 botão) | 1 a 1,5 | R$ 0 |
| A partir da semana 3 | 2 saídas de campo de 2 horas para recrutar diaristas e passadeiras; analisar cadastros | 4 a 5 | R$ 0 |
| Semana 6 | Habilitar o armazenamento de objetos (pede cartão) e o subdomínio do mapa | 0,5 | R$ 0 dentro da franquia |
| Semanas 6 a 8 | Ter o Android de ensaio, criar o projeto Firebase gratuito e instalar o aplicativo de ensaio | 1 | R$ 0 |
| Semanas 9 a 16 | Ensaio da corrida com 2 aparelhos | 1 por semana | R$ 0 |
| Assim que houver CNPJ | Abrir a conta Asaas de pessoa jurídica e pedir ao gerente o modelo de subcontas e a homologação (até lá: 10 subcontas, R$ 2.000 por subconta, 60 dias); pedir a verificação da empresa na Meta (WhatsApp) e o D-U-N-S; abrir a conta de organização no Google Play | 3 | Google Play US$ 25; demais R$ 0 |
| Partida da Fase 4 | Demanda: cartaz com QR em prédios e comércio da célula, com permissão escrita de síndicos e zeladores, e indicação de clientes | Dentro do ciclo | Impressão a cotar |
| Fase 4, cerca de 10 semanas | Ciclo assistido (LO-11): acompanhar cada pedido e entrar à mão nas falhas | 8 a 10 por semana | R$ 0 |
| Antes do primeiro Pix real | Contratar o plano pago do Supabase, ensaiar a restauração, pagar e conciliar 1 Pix de R$ 1,00 | 2 | Seção 8 |
| Antes da primeira corrida real | Atos A1 a A7 e A9 de `docs/operacao/18-pacote-de-ativacao.md`: credenciamento (aprovação publicada no Diário Oficial), seguro, contratos, homologação do pagamento e carteira de cada motorista no provedor, aparelhos, plantão, capital e teto; incluem selo de acessibilidade, credenciais de cada motorista e veículo e canal de dados com a Prefeitura | Variável | Seguro e taxas sem referência; teto do piloto proposto em até R$ 5.000 |

## 8. Orçamento por etapa

| Etapa | Gasto mensal | O que entra |
|---|---|---|
| Fases 0 a 3 | R$ 0 | Planos gratuitos de Supabase (2 projetos), Cloudflare, Firebase, roteador, geocodificador e envio de e-mail; mapa no armazenamento dentro da franquia |
| Véspera do primeiro pagamento real em diante | Até cerca de R$ 300 | Supabase pago: US$ 25 com o ensaio em outra organização gratuita, ou cerca de US$ 35 na mesma organização (planos não se misturam numa organização). Tarifa de Pix por recebimento (cerca de R$ 1,99, tabela pública do Asaas, a confirmar na conta). E-mail: US$ 20 se passar de 100 por dia. IA só com teto aprovado antes. Código de login por celular só se a decisão 21 for acionada, com custo apresentado antes. Apple (US$ 99 por ano) e Google (US$ 25, uma vez) só com aplicativo para publicar |
| Fora do teto, decididos à parte | | Empresa (abertura; contador, imposto sobre a comissão, nota fiscal e certificado: ordem de grandeza de R$ 130 a 900 por mês, a cotar na semana 1), marca, parecer, seguro, segunda pessoa, impressão, piloto de corridas |

**Premissa.** O repositório segue público nas Fases 0 a 3. Se ficar privado (`docs/DECISOES.md`, seção 8, item 1), a
aprovação obrigatória por ambiente do GitHub deixa de existir fora do plano Enterprise e o CI passa a ter cota (DD90,
DD100); por isso a decisão vem antes de LO-01 gravar plano e fichas no repositório. Cada gasto é apresentado antes, com
data e aceite anotados em `docs/ESTADO.md`.

## 9. Verificação

- **Em cada PR:** `npx tsc --noEmit -p .`, `npx eslint <arquivos> --max-warnings 0`, `npx vitest run <arquivos>`; pgTAP para cada migração nova; testes Deno das funções; `scripts/check-bundle-size.mjs` (o PR informa o efeito no total; teto só sobe no mesmo PR, com motivo registrado e volta marcada na retirada da tela antiga); `test/a11y/`; `test/seo/hydration-parity.test.tsx`; guardas de promessa e de texto; revisão por agente independente.
- **Jornadas no celular:** `node scripts/journeys/run.mjs --mock` a 390 x 844 e 360 x 640 gera 20 capturas ou mais e falha com rolagem horizontal, botão principal menor que 48 px, outro alvo menor que 44 px ou letra menor que 16 px em tela nova. Passadas extras: rede lenta simulada; letra do sistema em 130%; botão voltar do aparelho volta um passo sem perder o digitado; aparelho sem mapa pede corrida só com a busca de endereço. O mesmo roteiro roda contra a prévia com `--base`.
- **Busca:** as 20 frases da rodada zero, congeladas antes de qualquer ajuste, viram teste de CI: 18 trazem o serviço certo entre os 3 primeiros.
- **Duas sessões ao vivo:** `scripts/journeys/duas-sessoes.mjs` prova que a proposta enviada aparece na tela do cliente em até 3 s.
- **Avisos:** 19 de 20 envios em até 10 s no ensaio; e-mail e aviso no aparelho recebidos de verdade; em produção, um pedido de teste gera aviso entregue em até 2 minutos.
- **Banco:** consultas só de leitura ao ensaio pelo conector do Supabase. Produção nunca é escrita por agente; só pelos workflows de publicação, com sua aprovação.
- **Corrida na pilha local (simulação):** `scripts/test-ride-proximity-races.mjs` com 10 casos: aceite contra expiração; aceite contra cancelamento; aceite contra fim da busca; 2 aceites ao mesmo tempo; 2 pedidos disputando 1 motorista; posição vencida entre oferta e aceite; motorista com atendimento na janela; novo pedido com pedido anterior aberto; app do motorista encerrado em viagem; rede cai em viagem e a corrida termina sem sinal. Mais `scripts/ride-load-test.mjs` e Pix e gorjeta da corrida com Asaas Sandbox e posições sintéticas. A capacidade do plano gratuito na nuvem só é medida no piloto fechado.
- **Corrida no ensaio (modo real):** pelo menos 20 corridas com 2 aparelhos e o navegador do plantão, pelo roteiro de `docs/operacao/32-ambiente-de-ensaio.md`: tela bloqueada, perda de rede, troca de conta; motorista parado 10 min com tela bloqueada segue elegível; bateria medida em 2 h online; oferta com a permissão de tela cheia desligada; metas de oferta e aceite da seção 4; uma terceira conta tenta assinar o canal da corrida e é recusada; "Allow public access" do tempo real desligado no ensaio e na produção. O roteiro do doc 18 e o teste 149 seguem valendo com as chaves novas desligadas.
- **Pessoas:** leigo é quem nunca usou o Work Easy e não trabalha com tecnologia; em cada rodada, pelo menos 2 pessoas com 55 anos ou mais e 2 sem ensino médio completo (proposta); gente nova a cada rodada, no próprio celular. Cada participante entra com o próprio e-mail, liberado no ensaio só para a sessão; receber e digitar o código faz parte da tarefa. A tarefa do Pix termina quando a pessoa copia o código e diz o que faria no banco; no cadastro, documento e rosto de amostra. Ajuda é qualquer dica, gesto ou toque do condutor. Tarefas: pedir diarista para sábado; ver o preço e chegar ao Pix; cadastrar-se para trabalhar e responder a um pedido; pedir corrida e ver o preço; achar ajuda humana; no ensaio da corrida, o motorista fica online e aceita uma oferta. Cada rodada testa só as telas que mudaram. A parte do banco é observada nos primeiros pagamentos reais do ciclo assistido.
- **Números:** funil por etapa no admin (FD-01), placar dos portões (LO-06), tela "Hoje" (LO-05).
- **Publicação:** `publicar.yml` em ensaio seco, depois publicação com `DEPLOY` digitado, verificação de saúde e do marcador de versão; reversão ensaiada uma vez, com tempo anotado.

## 10. Riscos, escopo e o que não fazer

| Risco | Resposta |
|---|---|
| O gargalo é oferta, não código: hoje há zero profissional aprovado | Oferta antes da demanda (8 diaristas, 5 por distrito); fora da célula, lista de espera sem documento; Fase 4 no seu ritmo |
| A corrida real depende de 7 atos externos sem prazo conhecido | Começam na semana 1; ponto de controle na semana 10 e a cada 4 semanas; até lá a tela encaminha a outros apps (autorização vence em 13/12/2027, com alerta 30 e 7 dias antes) |
| Suas horas não bastam | Regra de horas da seção 7; rotina vira alerta ou tela "Hoje"; a segunda pessoa conduz rodadas e analisa cadastros |
| Cliente e diarista combinam por fora depois do primeiro serviço | A regra em vigor cobra 10% em todo serviço, inclusive recorrente (D14), e segue desligada. Resposta: "Chamar de novo", avaliação só de serviço pago no app, meta de 80% dos concluídos pagos no app, sem bloquear contato; antes de ligar a comissão, você decide a taxa da recorrência |
| Vínculo de emprego em serviço doméstico recorrente (LC 150/2015) | Trava de 2 dias por semana na mesma casa mantida; preço definido pela profissional; A08 no pacote ao advogado; SC-11 e SC-12 só ligam com a resposta |
| Limites de avaliação do Asaas (10 subcontas, R$ 2.000 por subconta, 60 dias) | Homologação pedida assim que houver CNPJ, com prazo por escrito no portão da Fase 4 |
| Passageiro não paga o Pix ao final | Pix em aberto bloqueia novo pedido; quem cobre o motorista é decisão sua antes da Fase 5 |
| O parecer nega um item de privacidade | Uma chave por item; os outros seguem |
| GPS com tela bloqueada, aviso e bateria em Android de entrada | Primeira prova da faixa B (DM-02): GPS e aviso simples com tela bloqueada (a função `ride-alerts` já existe), parado 10 min segue elegível, bateria em 2 h online |
| Permissão de tela cheia retirada pela loja do Google (Android 14 em diante) | Tela cheia só com o app aberto; tela bloqueada usa aviso com som; DM-05 medido com a permissão desligada |
| Aviso pelo navegador no iPhone só com o site instalado (iOS 16.4 em diante) | Queda automática para e-mail; cartão de instalar (FD-10) |
| Preço fechado sem dado de trânsito: no pico o motorista absorve a diferença | Fator por faixa de hora no tempo do preço; previsto contra real por corrida (DM-08) |
| A regra do canal ao vivo não roda no CI (o CI sobe o banco sem o serviço de tempo real) | Roteiro de recusa a terceira conta no ensaio e conferência do "Allow public access" (seção 9) |
| Limites de tamanho estouram com tela antiga e nova lado a lado | Kit só com classes existentes; telas sob demanda; tetos de total e de corrida sobem só no mesmo PR, com volta marcada na retirada (SC-14, QT-14, CP-13); telas novas de corrida entram na lista do grupo |
| 120 testes e cerca de 330 textos fixados em `/corridas` | Tela nova ao lado; a antiga só sai em CP-13, com tabela de equivalência dos testes |
| Banco gratuito sem cópia diária; projeto gratuito pausa após 7 dias de pouca atividade | Plano pago e restauração ensaiada antes da primeira cobrança real; toque diário no ensaio (LO-04) |
| Ensaio confundido com produção | Ambiente separado no GitHub, faixa "Prévia, dados de teste", `noindex`, teste que proíbe segredo de produção, roteiro de semeadura que aborta em produção |

**Fora do núcleo da corrida, por decisão:** cartão e dinheiro (só Pix ao final), ligação mascarada (o contato é o chat da
corrida, que fica), objeto esquecido (vai ao suporte), preço dinâmico, taxas de cancelamento e de espera, corrida agendada
ou para outra pessoa, corridas encadeadas, navegação própria, taxa de aceite, checagem de GPS falso no servidor e repasse
automático ao motorista.

**Escopo.** Já existe e fica: avaliação com moderação, denúncia e bloqueio, roteiro de suporte e disputa (O07), política
de reembolso, páginas de serviço por bairro, contrato de acessibilidade. Entra neste plano: identidade por etapas, ajuda
humana, botão de emergência, link de viagem. Fora deste plano: programa de indicação com recompensa, fidelidade, outro
idioma, verificação paga de documento.

**Não fazer:** modo simples separado; chat interno de serviços; IA de conversa ou para visitante; voz e foto no pedido por
enquanto (a tela ensina o microfone do teclado; áudio sem IA é reavaliado depois da segunda rodada); lojas antes da
empresa; anúncio pago ou venda de contato (D11); outra cidade antes dos portões; reescrever o motor; PostGIS antes do
gatilho; biblioteca de tradução agora; verificação de documento paga; análise de terceiros ou gravação de sessão; afrouxar
a regra de quatro olhos; usar contatos ou pacientes da clínica; mensagem fria por WhatsApp.

## 11. Logo após a aprovação

Na branch `claude/fervent-johnson-0glx0o`, um PR por vez: cada PR passa por um agente revisor independente, é aprovado
por você (pela prévia ou, antes de ela existir, pelas capturas) e é mesclado antes de o próximo abrir. Ordem:

1. **LO-01:** este plano, as decisões e a ficha de cada um dos 88 pacotes (o que muda, arquivos, banco e funções, testes, critérios de aceite, dependências), mais os dossiês do diagnóstico resumidos, em `docs/operacao/26-plano-leigo-corrida-mundo.md` e `docs/operacao/plano/`, com `docs/DECISOES.md` e `docs/ESTADO.md`. As fichas entram ajustadas a este plano (SQL simples no lugar de PostGIS, `ui_journeys`, códigos QT, ambiente `ensaio`); 4 são novas (EN-02, SC-03b, LO-15, LO-16). Nenhum pacote começa sem ficha no repositório. Se o dossiê temporário desta sessão se perder antes, as fichas são refeitas a partir deste plano e do código (1 a 2 dias a mais).
2. **LO-03:** pacote de 15 perguntas ao advogado e minutas, para saírem até 04/01/2027.
3. **FD-03 e FD-04:** chaves por jornada e convenção de textos (o trilho).
4. **FD-01 e LO-09:** medição de passos e o protocolo das rodadas.
5. **EN-01 e EN-02:** reconstrução do ensaio e roteador da zona (precisa do seu "sim", porque apaga o banco de ensaio, que hoje não tem contas).
6. **FD-02:** jornadas com captura e prévia.
7. **LO-04:** verificações diárias e alertas.
8. **Rodada zero**, depois de EN-01 e FD-02. Em paralelo, a sua lista da semana 1 (seção 7), com o roteiro de cada ato em 1 página.

## Apêndice A. Pacotes de trabalho

Esforço: P pequeno, M médio, G grande. Chave indica o que liga o pacote.

**Fundações e ensaio**

| ID | Esf. | O que entrega | Chave |
|---|---|---|---|
| EN-01 | G | Ensaio reconstruído com todas as migrações, `APP_ENV` de não produção, e-mail próprio e lista de e-mails, modo real fechado e roteiro de semeadura reexecutável (`supabase/ops/ensaio-janela.sql`); roteiro em `docs/operacao/32-ambiente-de-ensaio.md` | Ambiente `ensaio` |
| EN-02 | M | Roteador da zona: `_shared/ride-router.ts` com adaptador hospedado gratuito e reserva no OSRM; geocodificador no ensaio | Segredo da função |
| FD-01 | M | Eventos de passo sem identificar a pessoa, com teto e contagem de descarte; funil por etapa no admin | `journey_tracking_enabled` |
| FD-02 | M | 5 jornadas a 390 e 360 px com capturas; prévia ligada ao ensaio, com faixa e `noindex`; Playwright com versão fixa | Ambiente `ensaio` |
| FD-03 | M | Chave de interface por jornada e por aparelho, chaves de superfície, releitura das chaves, versão mínima do aplicativo | `ui_journeys`, `surface_*`, `min_client_build` |
| FD-04 | M | Textos em módulo por tela, glossário, termos proibidos, 53 erros reescritos com próxima ação | Sem chave |
| FD-05 | P | Dinheiro com moeda e fuso por praça no aplicativo; trava contra valor fixo e contra fuso literal em migração nova | Sem chave |
| FD-06 | G | Kit de interface simples e "Letras e botões maiores" | Telas atrás de `ui_journeys` |
| FD-07 | M | Caixa de revisão por usuário e recarga automática das telas de espera | `live_updates_enabled` |
| FD-08 | M | Praças, `market_id`, moeda e data por praça no banco; requisitos de cadastro como dado | `markets.status` |
| FD-09 | M | Avisos com ordem de canais e queda, link direto, 4 modelos que faltam, envio imediato | `notify_failover_enabled` |
| FD-10 | G | Aparelhos de qualquer papel, aviso no navegador, cartão de instalar, caminho às lojas | `device_push_enabled` |
| FD-11 | M | Um botão de publicar (banco, funções e site em ordem), `publicar.yml` | Ambiente `production` |
| FD-12 | M | Tela "O que está ligado" (com os sinais da corrida por função auditada), alertas de validade, roteiro de cópia manual e restauração | Só admin |
| FD-13 | M | Porta de provedor de pagamento, com Asaas como primeiro adaptador | Sem chave |
| FD-14 | M | Piloto de IA aberto por percentual pela tela admin, com teto diário | `ai_pilot_percent` |

**Serviços, quem precisa**

| ID | Esf. | O que entrega | Chave |
|---|---|---|---|
| SC-01 | M | Menu em 4 destinos, "Meus serviços", troca de papel em Conta | `ui_journeys.cliente` |
| SC-02 | M | Busca que entende frase leiga, com erro de digitação; saídas no zero resultado; bateria das 20 frases congeladas | idem |
| SC-03 | P | Home de uma pergunta, até 12 alvos de toque, até 6 atalhos (só ocupações da célula) | idem; `featured_occupations` |
| SC-03b | P | Página pública do serviço: botão Pedir no topo, regras recolhidas em "Ver detalhes", aviso de demonstração trocado pelo estado real (atende aqui ou lista de espera) | Direto, após prévia |
| SC-04 | P | Entrar sem atrito: envio no sexto dígito, erro ligado ao campo, rascunho preservado; passo de entrar medido à parte | `ui_journeys.cliente` |
| SC-05 | M | Pedido em 3 decisões (o quê, onde, quando), com rascunho de 24 h; pelo atalho, sem digitar | idem |
| SC-06 | M | Espera ao vivo, reavisar, cancelar e editar; cartão de quem respondeu (primeiro nome, bairro, o que a equipe conferiu e quando, nota e foto se houver) | idem |
| SC-07 | P | Pergunta de cidade e lista de espera fora da área | idem |
| SC-08 | M | Horários reais, endereço estruturado e contato depois do aceite | idem |
| SC-09 | M | Pix antes de começar, na mesma tela, com confirmação automática; 2 frases sobre destino do dinheiro e devolução; quem paga a tarifa do Pix | idem |
| SC-10 | M | Concluir, avaliar e "Chamar de novo" em uma tela; "Tive um problema" até concluir; até 8 rótulos de situação | idem |
| SC-11 | G | Contratação imediata com preço fechado e horário real | `instant_booking_enabled` |
| SC-12 | G | Chamar agora: oferta a vários, o primeiro que aceita fica | `call_now_enabled` |
| SC-13 | M | IA como segunda porta, invisível, com a mesma lista de intenções | `request_assist_enabled` |
| SC-14 | M | Virar a chave, retirar as telas antigas, registrar termos sem resultado | `ui_journeys.cliente` em `on` |

**Serviços, quem trabalha**

| ID | Esf. | O que entrega | Chave |
|---|---|---|---|
| QT-01 | P | Porta "Quero trabalhar" em `/para-profissionais` | Direto, após prévia |
| QT-02 | M | Cadastro em uma tela: nome, o que faz, onde atende, celular; fora da célula, lista de espera sem documento | `ui_journeys.trabalho` |
| QT-03 | M | Verificação por etapa, decidida no servidor | `progressive_verification_enabled` |
| QT-04 | M | Documento e selfie pela câmera; guia de antecedentes | `ui_journeys.trabalho` |
| QT-05 | M | Data prevista (não promessa) e avisos de aprovado, devolvido e ocupação liberada | idem |
| QT-06 | M | Admin: fila por prazo, contadores e análise em uma tela, também para a segunda pessoa | Só admin |
| QT-07 | P | Início com "Seu próximo passo" | `ui_journeys.trabalho` |
| QT-08 | M | Área de trabalho com 4 abas e "Mais" | idem |
| QT-09 | M | Pedido novo em segundos e aceite em 1 toque; "Começar" só depois do Pix pago | idem |
| QT-10 | M | Modo simples em proposta, orçamento e agenda | idem |
| QT-11 | M | Ganhos e cadastro de recebimento adiado e guiado | idem |
| QT-12 | G | Saldo, chave Pix e repasse | `provider_payout_enabled` |
| QT-13 | M | Dirigir como modo de trabalho e lista de espera de motoristas por cidade | `ui_journeys.trabalho` |
| QT-14 | P | Retirada das telas antigas | `ui_journeys.trabalho` em `on` |

**Corrida, passageiro**

| ID | Esf. | O que entrega | Chave |
|---|---|---|---|
| CP-01 | M | Tela única guiada pelo estado | `ui_journeys.corrida` |
| CP-02 | M | Busca única de endereço: sugestões locais, número, pino, Casa, Trabalho, recentes; limite para visitante | idem; ajustes de endereço com chave própria (decisão 18) |
| CP-03 | P | Sem rede própria: "Avise-me" e outros apps na mesma tela | idem |
| CP-04 | M | Estimativa em uma chamada, visível ao visitante, com paridade de preço provada | Item "preço antes do login" |
| CP-05 | M | Confirmar embarque e pedir em um toque | Rede do ambiente |
| CP-06 | P | Procurando motorista: tela viva, cancelar, 3 saídas aos 90 s; a busca cancela aos 120 s | idem |
| CP-07 | P | Cartão do motorista, código de embarque automático; avisos de aceite, chegada e fim | idem |
| CP-08 | M | Carro ao vivo desde o aceite, cor do carro e nota no cartão | Item "carro desde o aceite" |
| CP-09 | M | Compartilhar por link sem conta; botão de emergência | Item "link sem conta" |
| CP-10 | M | Pix dentro do aplicativo, com confirmação automática; Pix em aberto bloqueia novo pedido; provado na pilha local | Monetização do ambiente |
| CP-11 | M | Fim da viagem em uma tela: estrelas, gorjeta de R$ 5, 10 ou 15, recibo, histórico | `ui_journeys.corrida` |
| CP-12 | P | Mudar destino ou parada com diferença de preço; cancelamento com regra clara | idem |
| CP-13 | M | Tela nova como padrão e retirada da tela antiga | `ui_journeys.corrida` em `on` |

**Corrida, motorista, despacho e mapa**

| ID | Esf. | O que entrega | Chave |
|---|---|---|---|
| DM-01 | M | Posição quente por motorista, 3 funções de distância, modo de despacho por praça, gatilho de PostGIS escrito | `private.ride_market_dispatch` |
| DM-02 | G | "Ficar online", batimento e presença, com consentimento; APK de ensaio; prova de GPS, aviso, parado 10 min e bateria | `location_enabled` do ambiente |
| DM-03 | G | Despacho por proximidade nas duas costuras, 1 oferta por motorista, cancelamento aos 120 s, tarefa de 5 s, rodadas e estados preservados | Praça em `proximity` |
| DM-04 | G | Entrada própria do motorista, uma ação por estado | `ui_journeys.motorista` |
| DM-05 | G | Oferta em tela cheia com o app aberto e aviso com som que a abre; medida também sem a permissão de tela cheia; aviso quando o passageiro cancela ou muda o destino | `device_push_enabled`; item "valor e destino na oferta" |
| DM-06 | M | Canal privado por corrida; dono único da regra "desde o aceite" | Por praça |
| DM-07 | M | Reserva automática entre roteadores; ordenação de candidatos por tempo de rota | Segredo da função |
| DM-08 | M | Previsão de chegada automática e calibrada; fator por hora no tempo do preço | Praça em `proximity` |
| DM-09 | M | Um só mapa, com a região metropolitana inteira | Variável de build |
| DM-10 | P | Ganhos de hoje e da semana | `ui_journeys.motorista` |
| DM-11 | M | Cadastro do motorista em passos, com câmera, data prevista e aviso | idem |
| DM-12 | M | Tarifas por praça e classe em tela administrativa auditada, com 2 aprovadores | Só admin |
| DM-13 | M | Regras de cancelamento, espera e não comparecimento | Por praça |
| DM-14 | M | Teste de carga, medição por corrida e gatilhos de escala | Só pilha local |

**Lançamento e operação**

| ID | Esf. | O que entrega |
|---|---|---|
| LO-01 | P | Decisões, plano e fichas dos 88 pacotes no repositório; página de estado |
| LO-02 | P | Célula de lançamento gravada e ciclo redeclarado por portões |
| LO-03 | M | Minutas enviadas; pacote de 15 perguntas ao advogado; caminho crítico A1 a A7 com responsável, prazo e custo |
| LO-04 | M | Verificações diárias e alertas, 1 e-mail por dia no máximo; toque diário no ensaio |
| LO-05 | M | Tela "Hoje" e menu do admin em grupos |
| LO-06 | M | Métricas de liquidez e placar dos 4 níveis de portão |
| LO-07 | M | Recrutamento medido por canal, kit de campo, origem do cadastro registrada |
| LO-08 | M | Empresa aberta, respostas do parecer incorporadas, textos em vigor com um único reaceite |
| LO-09 | P | Protocolo das rodadas com leigos (seção 9) |
| LO-10 | P | Véspera do primeiro pagamento real |
| LO-11 | G | Ciclo de atendimento assistido até o primeiro serviço pago e avaliado |
| LO-12 | P | Segunda pessoa nomeada, com papel escrito (pode adiantar) |
| LO-13 | M | Relatório de impacto, registro de operações e consentimentos dos 4 itens (depende de LO-03) |
| LO-14 | M | Protocolo do primeiro turno e do piloto de corridas |
| LO-15 | M | Remessa diária de dados à Prefeitura e fechamento mensal (a detalhar com o CMUV) |
| LO-16 | M | Certificação de acessibilidade digital da versão nova |

## Apêndice B. Glossário

- **Chave:** interruptor que liga ou desliga uma parte do site sem publicar de novo. **Portão:** número a atingir para passar de etapa.
- **Célula:** ocupações e bairros do lançamento. **Praça:** cidade ou zona onde a corrida opera.
- **Ensaio:** cópia de teste do sistema, sem clientes reais. **Prévia:** endereço de teste para ver a tela antes de publicar. **Pilha local:** o sistema inteiro rodando na máquina de quem programa.
- **Modo simulação e modo real:** modos do banco de corridas; só o real aceita GPS de aparelho; só a simulação aceita pagamento de teste da corrida.
- **PR:** pedido de mudança no código, revisado antes de entrar. **RPC:** função do banco chamada pelo aplicativo. **pgTAP:** testes automáticos do banco.
- **CSP:** lista de endereços que o site pode acessar; protege contra código injetado. **PostGIS:** extensão de mapas do banco. **PMTiles:** arquivo único com o mapa.
- **SUS:** questionário de usabilidade, nota de 0 a 100 (68 é a média de mercado).
- **Modo sombra:** motoristas online sem passageiros, para medir cobertura antes do piloto.
- **Idempotência:** repetir o mesmo pedido não duplica a ação (um toque duplo não cria duas corridas).
- **D e DD:** números no registro de decisões (`docs/DECISOES.md`). **Quatro olhos:** mudança ao vivo de corrida é proposta por um administrador e aprovada por outro (DD132).
- **A1 a A9:** atos de ativação da corrida (`docs/operacao/18-pacote-de-ativacao.md`); A9 é a primeira corrida real, com Pix, divisão e recibo conciliados.
