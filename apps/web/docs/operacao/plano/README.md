# Fichas dos pacotes

Uma ficha por pacote do plano (`../26-plano-leigo-corrida-mundo.md`). Nenhum pacote começa sem ficha; o plano prevalece sobre a ficha em caso de conflito.

| Pacote | Fase | Esf. | Entrega |
|---|---|---|---|
| [CP-01](CP-01.md) | 1. Simples à vista | M | Tela única guiada pelo estado |
| [CP-02](CP-02.md) | 1. Simples à vista | M | Busca única de endereço: sugestões locais, número, pino, Casa, Trabalho, recentes; limite para visitante |
| [CP-03](CP-03.md) | 1. Simples à vista | P | Sem rede própria: "Avise-me" e outros apps na mesma tela |
| [CP-04](CP-04.md) | 2. Duas portas completas | M | Estimativa em uma chamada, visível ao visitante, com paridade de preço provada |
| [CP-05](CP-05.md) | 2. Duas portas completas | M | Confirmar embarque e pedir em um toque |
| [CP-06](CP-06.md) | 2. Duas portas completas | P | Procurando motorista: tela viva, cancelar, 3 saídas aos 90 s; a busca cancela aos 120 s |
| [CP-07](CP-07.md) | 2. Duas portas completas | P | Cartão do motorista, código de embarque automático; avisos de aceite, chegada e fim |
| [CP-08](CP-08.md) | 3. Corrida viva no ensaio | M | Carro ao vivo desde o aceite, cor do carro e nota no cartão |
| [CP-09](CP-09.md) | 3. Corrida viva no ensaio | M | Compartilhar por link sem conta; botão de emergência |
| [CP-10](CP-10.md) | 3. Corrida viva no ensaio | M | Pix dentro do aplicativo, com confirmação automática; Pix em aberto bloqueia novo pedido; provado na pilha local |
| [CP-11](CP-11.md) | 3. Corrida viva no ensaio | M | Fim da viagem em uma tela: estrelas, gorjeta de R$ 5, 10 ou 15, recibo, histórico |
| [CP-12](CP-12.md) | 3. Corrida viva no ensaio | P | Mudar destino ou parada com diferença de preço; cancelamento com regra clara |
| [CP-13](CP-13.md) | 4. Primeiro dinheiro real em serviços | M | Tela nova como padrão e retirada da tela antiga |
| [DM-01](DM-01.md) | 2. Duas portas completas | M | Posição quente por motorista, 3 funções de distância, modo de despacho por praça, gatilho de PostGIS escrito |
| [DM-02](DM-02.md) | 2. Duas portas completas | G | "Ficar online", batimento e presença, com consentimento; APK de ensaio; prova de GPS, aviso, parado 10 min e bateria |
| [DM-03](DM-03.md) | 3. Corrida viva no ensaio | G | Despacho por proximidade nas duas costuras, 1 oferta por motorista, cancelamento aos 120 s, tarefa de 5 s, rodadas e estados preservados |
| [DM-04](DM-04.md) | 3. Corrida viva no ensaio | G | Entrada própria do motorista, uma ação por estado |
| [DM-05](DM-05.md) | 3. Corrida viva no ensaio | G | Oferta em tela cheia com o app aberto e aviso com som que a abre; medida também sem a permissão de tela cheia; aviso quando o passageiro cancela ou muda o destino |
| [DM-06](DM-06.md) | 3. Corrida viva no ensaio | M | Canal privado por corrida; dono único da regra "desde o aceite" |
| [DM-07](DM-07.md) | 3. Corrida viva no ensaio | M | Reserva automática entre roteadores; ordenação de candidatos por tempo de rota |
| [DM-08](DM-08.md) | 3. Corrida viva no ensaio | M | Previsão de chegada automática e calibrada; fator por hora no tempo do preço |
| [DM-09](DM-09.md) | 2. Duas portas completas | M | Um só mapa, com a região metropolitana inteira |
| [DM-10](DM-10.md) | 3. Corrida viva no ensaio | P | Ganhos de hoje e da semana |
| [DM-11](DM-11.md) | 3. Corrida viva no ensaio | M | Cadastro do motorista em passos, com câmera, data prevista e aviso |
| [DM-12](DM-12.md) | 3. Corrida viva no ensaio | M | Tarifas por praça e classe em tela administrativa auditada, com 2 aprovadores |
| [DM-13](DM-13.md) | 3. Corrida viva no ensaio | M | Regras de cancelamento, espera e não comparecimento |
| [DM-14](DM-14.md) | 3. Corrida viva no ensaio | M | Teste de carga, medição por corrida e gatilhos de escala |
| [EN-01](EN-01.md) | 0. Chão firme | G | Ensaio reconstruído com todas as migrações, `APP_ENV` de não produção, e-mail próprio e lista de e-mails, modo real fechado e roteiro de semeadura reexecutável (`supabase/ops/ensaio-janela.sql`); roteiro em `docs/operacao/32-ambiente-de-ensaio.md` |
| [EN-02](EN-02.md) | 0. Chão firme | M | Roteador da zona: `_shared/ride-router.ts` com adaptador hospedado gratuito e reserva no OSRM; geocodificador no ensaio |
| [FD-01](FD-01.md) | 0. Chão firme | M | Eventos de passo sem identificar a pessoa, com teto e contagem de descarte; funil por etapa no admin |
| [FD-02](FD-02.md) | 0. Chão firme | M | 5 jornadas a 390 e 360 px com capturas; prévia ligada ao ensaio, com faixa e `noindex`; Playwright com versão fixa |
| [FD-03](FD-03.md) | 0. Chão firme | M | Chave de interface por jornada e por aparelho, chaves de superfície, releitura das chaves, versão mínima do aplicativo |
| [FD-04](FD-04.md) | 0. Chão firme | M | Textos em módulo por tela, glossário, termos proibidos, 53 erros reescritos com próxima ação |
| [FD-05](FD-05.md) | 1. Simples à vista | P | Dinheiro com moeda e fuso por praça no aplicativo; trava contra valor fixo e contra fuso literal em migração nova |
| [FD-06](FD-06.md) | 1. Simples à vista | G | Kit de interface simples e "Letras e botões maiores" |
| [FD-07](FD-07.md) | 2. Duas portas completas | M | Caixa de revisão por usuário e recarga automática das telas de espera |
| [FD-08](FD-08.md) | 4. Primeiro dinheiro real em serviços | M | Praças, `market_id`, moeda e data por praça no banco; requisitos de cadastro como dado |
| [FD-09](FD-09.md) | 1. Simples à vista | M | Avisos com ordem de canais e queda, link direto, 4 modelos que faltam, envio imediato |
| [FD-10](FD-10.md) | 2. Duas portas completas | G | Aparelhos de qualquer papel, aviso no navegador, cartão de instalar, caminho às lojas |
| [FD-11](FD-11.md) | 2. Duas portas completas | M | Um botão de publicar (banco, funções e site em ordem), `publicar.yml` |
| [FD-12](FD-12.md) | 2. Duas portas completas | M | Tela "O que está ligado" (com os sinais da corrida por função auditada), alertas de validade, roteiro de cópia manual e restauração |
| [FD-13](FD-13.md) | 4. Primeiro dinheiro real em serviços | M | Porta de provedor de pagamento, com Asaas como primeiro adaptador |
| [FD-14](FD-14.md) | 4. Primeiro dinheiro real em serviços | M | Piloto de IA aberto por percentual pela tela admin, com teto diário |
| [LO-01](LO-01.md) | 0. Chão firme | P | Decisões, plano e fichas dos 88 pacotes no repositório; página de estado |
| [LO-02](LO-02.md) | 1. Simples à vista | P | Célula de lançamento gravada e ciclo redeclarado por portões |
| [LO-03](LO-03.md) | 0. Chão firme | M | Minutas enviadas; pacote de 15 perguntas ao advogado; caminho crítico A1 a A7 com responsável, prazo e custo |
| [LO-04](LO-04.md) | 0. Chão firme | M | Verificações diárias e alertas, 1 e-mail por dia no máximo; toque diário no ensaio |
| [LO-05](LO-05.md) | 1. Simples à vista | M | Tela "Hoje" e menu do admin em grupos |
| [LO-06](LO-06.md) | 1. Simples à vista | M | Métricas de liquidez e placar dos 4 níveis de portão |
| [LO-07](LO-07.md) | 1. Simples à vista | M | Recrutamento medido por canal, kit de campo, origem do cadastro registrada |
| [LO-08](LO-08.md) | 4. Primeiro dinheiro real em serviços | M | Empresa aberta, respostas do parecer incorporadas, textos em vigor com um único reaceite |
| [LO-09](LO-09.md) | 0. Chão firme | P | Protocolo das rodadas com leigos (seção 9) |
| [LO-10](LO-10.md) | 4. Primeiro dinheiro real em serviços | P | Véspera do primeiro pagamento real |
| [LO-11](LO-11.md) | 4. Primeiro dinheiro real em serviços | G | Ciclo de atendimento assistido até o primeiro serviço pago e avaliado |
| [LO-12](LO-12.md) | 3. Corrida viva no ensaio | P | Segunda pessoa nomeada, com papel escrito (pode adiantar) |
| [LO-13](LO-13.md) | 3. Corrida viva no ensaio | M | Relatório de impacto, registro de operações e consentimentos dos 4 itens (depende de LO-03) |
| [LO-14](LO-14.md) | 5. Ligar a corrida em uma praça | M | Protocolo do primeiro turno e do piloto de corridas |
| [LO-15](LO-15.md) | 5. Ligar a corrida em uma praça | M | Remessa diária de dados à Prefeitura e fechamento mensal (a detalhar com o CMUV) |
| [LO-16](LO-16.md) | 5. Ligar a corrida em uma praça | M | Certificação de acessibilidade digital da versão nova |
| [QT-01](QT-01.md) | 1. Simples à vista | P | Porta "Quero trabalhar" em `/para-profissionais` |
| [QT-02](QT-02.md) | 2. Duas portas completas | M | Cadastro em uma tela: nome, o que faz, onde atende, celular; fora da célula, lista de espera sem documento |
| [QT-03](QT-03.md) | 2. Duas portas completas | M | Verificação por etapa, decidida no servidor |
| [QT-04](QT-04.md) | 2. Duas portas completas | M | Documento e selfie pela câmera; guia de antecedentes |
| [QT-05](QT-05.md) | 2. Duas portas completas | M | Data prevista (não promessa) e avisos de aprovado, devolvido e ocupação liberada |
| [QT-06](QT-06.md) | 2. Duas portas completas | M | Admin: fila por prazo, contadores e análise em uma tela, também para a segunda pessoa |
| [QT-07](QT-07.md) | 2. Duas portas completas | P | Início com "Seu próximo passo" |
| [QT-08](QT-08.md) | 2. Duas portas completas | M | Área de trabalho com 4 abas e "Mais" |
| [QT-09](QT-09.md) | 2. Duas portas completas | M | Pedido novo em segundos e aceite em 1 toque; "Começar" só depois do Pix pago |
| [QT-10](QT-10.md) | 2. Duas portas completas | M | Modo simples em proposta, orçamento e agenda |
| [QT-11](QT-11.md) | 2. Duas portas completas | M | Ganhos e cadastro de recebimento adiado e guiado |
| [QT-12](QT-12.md) | 4. Primeiro dinheiro real em serviços | G | Saldo, chave Pix e repasse |
| [QT-13](QT-13.md) | 3. Corrida viva no ensaio | M | Dirigir como modo de trabalho e lista de espera de motoristas por cidade |
| [QT-14](QT-14.md) | 4. Primeiro dinheiro real em serviços | P | Retirada das telas antigas |
| [SC-01](SC-01.md) | 1. Simples à vista | M | Menu em 4 destinos, "Meus serviços", troca de papel em Conta |
| [SC-02](SC-02.md) | 1. Simples à vista | M | Busca que entende frase leiga, com erro de digitação; saídas no zero resultado; bateria das 20 frases congeladas |
| [SC-03](SC-03.md) | 1. Simples à vista | P | Home de uma pergunta, até 12 alvos de toque, até 6 atalhos (só ocupações da célula) |
| [SC-03b](SC-03b.md) | 1. Simples à vista | P | Página pública do serviço: botão Pedir no topo, regras recolhidas em "Ver detalhes", aviso de demonstração trocado pelo estado real (atende aqui ou lista de espera) |
| [SC-04](SC-04.md) | 1. Simples à vista | P | Entrar sem atrito: envio no sexto dígito, erro ligado ao campo, rascunho preservado; passo de entrar medido à parte |
| [SC-05](SC-05.md) | 2. Duas portas completas | M | Pedido em 3 decisões (o quê, onde, quando), com rascunho de 24 h; pelo atalho, sem digitar |
| [SC-06](SC-06.md) | 2. Duas portas completas | M | Espera ao vivo, reavisar, cancelar e editar; cartão de quem respondeu (primeiro nome, bairro, o que a equipe conferiu e quando, nota e foto se houver) |
| [SC-07](SC-07.md) | 2. Duas portas completas | P | Pergunta de cidade e lista de espera fora da área |
| [SC-08](SC-08.md) | 2. Duas portas completas | M | Horários reais, endereço estruturado e contato depois do aceite |
| [SC-09](SC-09.md) | 2. Duas portas completas | M | Pix antes de começar, na mesma tela, com confirmação automática; 2 frases sobre destino do dinheiro e devolução; quem paga a tarifa do Pix |
| [SC-10](SC-10.md) | 2. Duas portas completas | M | Concluir, avaliar e "Chamar de novo" em uma tela; "Tive um problema" até concluir; até 8 rótulos de situação |
| [SC-11](SC-11.md) | 4. Primeiro dinheiro real em serviços | G | Contratação imediata com preço fechado e horário real |
| [SC-12](SC-12.md) | 4. Primeiro dinheiro real em serviços | G | Chamar agora: oferta a vários, o primeiro que aceita fica |
| [SC-13](SC-13.md) | 4. Primeiro dinheiro real em serviços | M | IA como segunda porta, invisível, com a mesma lista de intenções |
| [SC-14](SC-14.md) | 4. Primeiro dinheiro real em serviços | M | Virar a chave, retirar as telas antigas, registrar termos sem resultado |
