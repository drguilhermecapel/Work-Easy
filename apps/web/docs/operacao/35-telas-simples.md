# Telas simples para todos (O35)

Documento O35 · 25/12/2026. Decisão DD237. Versão curta, para o dono e para quem mexer nas telas depois.

**Por que mudou.** O dono testou o site no celular em 25/12/2026 e escreveu: "O site não está nada simplificado no teste". As telas novas estavam publicadas, mas desligadas para todos. Ao percorrê-las como uma pessoa leiga, cinco leitores acharam pontos em que elas também travavam. Este documento diz o que ficou diferente, onde cada coisa foi parar e como voltar.

## O que a pessoa vê agora

Medido em um celular simulado de 390 x 844, com banco de mentira. "Palavras" não conta cabeçalho, rodapé nem barra de baixo.

Páginas, medidas no mesmo dia e com o mesmo programa. "Antes" é a versão publicada quando o dono testou.

| Página | Antes | Agora |
|---|---|---|
| Página inicial | 136 palavras, 17 alvos de toque, 2.872 px de altura | 27 palavras, 7 alvos, 965 px |
| Um serviço (diarista) | 456 palavras, 4.524 px | 25 palavras, 1.225 px |
| Todos os serviços | 101 palavras | 44 palavras |
| Entrar | 38 palavras, 6 alvos | 25 palavras, 2 alvos |
| Minha conta | 378 palavras, 3.360 px | 21 palavras, 844 px |
| Como funciona | 558 palavras | 141 palavras; o resto abre ao toque |
| Para famílias | 745 palavras | 124 palavras; o resto abre ao toque |
| Agenda de quem trabalha | 250 palavras, 39 textos com letra pequena | 182 palavras, nenhum texto com letra pequena |
| Cadastro já enviado | 204 palavras | 51 palavras (42 depois de aprovado): uma lista curta e uma tela por parte |

Caminhos. "Antes" são as telas novas como estavam publicadas, ainda desligadas.

| Caminho | Antes | Agora |
|---|---|---|
| Pedir um serviço, até conferir | 9 toques, e "vila madalena" era recusada | 5 toques e 1 campo; nomes populares de bairro valem |
| Pedir um serviço, até enviar (conta nova) | 17 toques | 13 toques |
| Achar pelo jeito de falar ("fachina", "moça pra ajudar em casa") | Não chegava a nenhum serviço | 2 toques |
| Esperar resposta quando ninguém atende ali | 86 palavras, dizia "Avisando profissionais" | 45 palavras, diz a verdade e tem um botão, "Falar com uma pessoa" |
| Atendimento aceito, lado de quem contratou | 163 palavras | 75 palavras |
| Orçamento já respondido, lado de quem contratou | 199 palavras | 35 palavras |
| Cadastro de quem trabalha, até o primeiro documento | 9 toques, 7 telas, o mesmo formulário duas vezes, 1.606 px | 9 toques, 9 telas, uma pergunta por vez, 899 px. O número de toques não caiu |
| Mandar um preço | 4 toques, e nada dizia que foi | 3 toques e "Preço enviado. A resposta do cliente aparece aqui." |
| Primeiro preço de quem trabalha | 6 toques, 7 campos | 2 toques, 1 campo |
| Endereço e telefone do trabalho aceito | Em nenhuma tela | No próprio cartão, no dia ou na véspera; nos outros dias, 1 toque |
| Terminar um trabalho | 2 toques | 3 toques: pergunta antes, porque não dá para desfazer |
| Querer uma corrida com a rede fechada | 7 toques, 2 campos, 6 telas até saber | 1 toque e 1 campo: a busca já responde "Ainda não temos motoristas" |
| Querer dirigir com a rede fechada | 6 toques, 2 campos, 6 telas até saber | 1 toque: o cartão diz "Ainda não abriu" |

O atendimento pago ficou maior (de 37 para 79 palavras), porque agora traz o endereço, o telefone e em que passo está.

## Onde foi parar o que saiu

| Antes | Agora |
|---|---|
| Botão de três linhas no celular | Só a barra de baixo, com até 4 lugares |
| Trocar de "cliente" para "profissional" em Minha conta | O menu segue a página aberta. "Trabalho" leva ao lado de quem trabalha |
| "Corrida" no menu e na página inicial | Aparecem sozinhos até 5 minutos depois que a rede abrir. O endereço `/corridas` continua valendo e diz a verdade |
| "Avise-me quando houver corridas" | Saiu: ninguém enviava o aviso. Quem já pediu pode sair em `/corridas` |
| `/pedidos` e `/atendimentos`, duas listas | "Meus serviços" (`/meus-servicos`), uma lista só |
| "Planejar vários serviços" em Minha conta | Saiu do caminho. O endereço `/pedidos/projeto` continua valendo, com os planos já salvos |
| Formulário inteiro do cadastro | Uma parte por tela: `/pro/cadastro?parte=nome`, `bairros`, `documentos` ou `registro`. A página inteira fica em `?ver=tudo` |
| Painel completo do motorista | `/corridas/motorista?completo=1` |
| Tema escuro no rodapé | Minha conta, "Tela escura (em teste)" |
| Excluir a conta solto na página | Minha conta, "Privacidade e excluir conta" |
| Regras e fontes abertas na página do serviço | "Ver detalhes deste serviço", fechado |

## O que mudou no jeito de funcionar

- Quem procura "emprego" ou "vaga" é levado a "Quero trabalhar".
- Um pedido aberto cujo dia já passou convida a escolher outro dia.
- Terminar o trabalho de um cliente próprio já oferece "Cobrar".
- Com a internet fraca, a tela diz que não carregou e tem o botão "Tentar de novo". Quem já tem cadastro não é mais convidado a se cadastrar de novo quando a rede cai.
- Uma leitura que passa de 20 segundos vira esse aviso. O que só pode acontecer uma vez (reserva, código de entrada, foto) espera o tempo que precisar.
- Quem sai da tela enquanto algo está sendo enviado fica onde está: a resposta atrasada não puxa mais a pessoa de volta. Quem volta antes da resposta é levado ao que enviou, e o mesmo pedido não vai duas vezes.
- O telefone já salvo na conta não se perde quando o pedido é enviado com a internet falhando.
- O preço de um orçamento já enviado pode ser corrigido: o cliente vê o valor novo no mesmo link. Antes o banco recusava.
- Dá para começar um orçamento enquanto outro ainda está sendo salvo. Se um deles falhar, a lista diz qual e tem "Abrir e tentar de novo".

## Como publicar

1. Depois do merge, espere o "Web CI" de `main` ficar verde (uns 8 minutos) e rode "Publicar tudo (banco, funções e site)", com "Ensaio" desmarcado e a palavra DEPLOY digitada (com "Ensaio" marcado, que é como o botão vem, nada é publicado). Publicar antes disso não muda nada: a publicação para sozinha. Se outra publicação estiver esperando aprovação, a nova só começa depois que ela terminar.
2. Aprove o banco. Quando ele terminar, uns 3 minutos depois, o GitHub pede a aprovação do site: aprove logo. O aviso "Não há prévia desta versão" é normal.
3. Espere a publicação do site ficar verde (uns 8 minutos). No celular, feche a aba do WorkEasy e abra o endereço de novo. Quem já usava o site vê a versão antiga por alguns segundos, até aparecer a faixa "Há uma versão nova do WorkEasy. Atualize para usá-la." Toque em "Atualizar".
4. Se aparecer "Algo não funcionou como esperado", toque em "Recarregar página".

## Como voltar

- **Para todos:** Administração, "O que está ligado", "Telas novas". São quatro caminhos: no que tiver problema, escolha "Ninguém" e toque em "Confirmar mudança". Vale em até 5 minutos.
- **Só naquela aba:** `?ui=antiga` no fim do endereço. `?ui=padrao` desfaz.
- As telas antigas saem do código em SC-14, QT-14 e CP-13, depois de 2 semanas sem regressão.

## O que ainda não está resolvido

**Depende do dono**

| Assunto | Como está | O que decide |
|---|---|---|
| Quem atende | Nenhum profissional aprovado: todo pedido termina em "Ainda não temos ninguém" | Recrutar e aprovar as primeiras pessoas |
| Aviso de aprovação | Quem se cadastra precisa voltar ao site para ver a resposta | Ligar `notify_failover_enabled` (DD169) |
| Saber onde as pessoas param | Nada é medido | Ligar `journey_tracking_enabled` |
| Bairros do lançamento | Nenhum marcado: só na tela de conferir a pessoa lê que ninguém atende ali | Marcar `pilot_neighborhoods`: o aviso passa a vir na pergunta "Onde?", e os serviços fora do lançamento ficam "em breve", com lista de espera (DD240) |
| Lista de espera de motoristas | Desligada: a tela só diz que não abriu | Ligar `driver_waitlist_enabled` só se alguém for mandar o aviso (DD219) |
| Dinheiro do trabalho | Passar o valor da conta de recebimento para o banco não tem botão: a tela manda falar com a gente | Ligar `provider_payout_enabled` antes do primeiro serviço pago |
| Documentos | O cadastro pede 4 ou 5 arquivos de uma vez | Pedir por etapa depende da pergunta 15 ao advogado (DD183) |
| Preço "por dia" | Sem a duração, o cliente reserva só 1 hora. O formulário avisa em "Mais opções" | O dia inteiro deve ser o padrão? |
| Começar sem receber | Quem trabalha pode tocar em "Começar" antes do Pix; a tela avisa e pergunta | Bloquear ou só avisar? |
| Palavras da política de cancelamento | `docs/juridico/04` diz "Iniciar" e "Concluir"; a tela diz "Começar" e "Terminar" | Revisão com o advogado |

**Depende de código, para um próximo pacote**

- Em um agendamento direto, quem trabalha não vê o bairro antes de aceitar: `bookings` não guarda esse dado.
- Um cliente com conta e sem CPF não pode ser cobrado pelo app: o CPF que ele escreve no primeiro Pix vai só para a empresa de pagamento, não para o cadastro que a cobrança lê.
- Com "Letras e botões maiores" em um celular de 360 x 640, o botão principal de algumas telas fica abaixo da primeira tela.
- Em janela anônima, ou depois de 24 horas, recarregar no meio do pedido perde as respostas.
- Na cobrança e na resposta com preço, o que foi escrito não fica guardado se a página recarregar.
- Na lista de bairros, "Pronto" espera o último toque ser gravado; o Voltar do celular não espera nem avisa se falhou.
- Quem sai de um formulário antes da resposta só é avisado de uma falha nos orçamentos e em "Novo cliente", na lista. No pedido, no cadastro e em "Novo cliente" (menos o CPF), o que escreveu fica guardado por 24 horas. Ao mudar um cliente, no preço, na cobrança, na resposta com preço e na correção do registro, não fica.
- Corrigir o preço de um orçamento já enviado são dois passos no banco. Se a página fechar no meio, ele volta a "Rascunho" e o link do cliente só abre depois de um novo envio. Uma função única no banco resolve.
- Em um orçamento já salvo, corrigir uma letra no meio do primeiro nome ("Calros" para "Carlos") tira o celular do cliente, e a tela não avisa: é preciso conferir em "Mais opções". E, em um orçamento que falhou e foi aberto de novo, corrigir o primeiro nome troca um número escrito à mão pelo do cadastro do cliente.
- "Novo cliente": quem vai a outra tela antes da resposta não lê "salvo"; o cliente aparece na lista. Se a resposta se perde depois de gravado, tentar de novo cria um segundo cliente igual.
- Antes de ligar "Chamar agora" (hoje desligado): quem perdeu a resposta e toca de novo horas depois abre a chamada que já acabou.
- Quando a comissão ligar, a página do atendimento de quem trabalha ainda não mostra o valor líquido.
- O aceite dos termos, da privacidade e da idade no cadastro é cobrado só pela tela: `start_provider` não recusa um cadastro sem eles.
- `/para-familias` termina em um pedido comum de "Cuidador de idosos"; não há caminho próprio para plantão.
- "Ver detalhes" mostra "(a confirmar)" nas ocupações cuja regra ainda não foi conferida em `catalog/policies.json`.
- Depois que o cadastro existe, o Voltar do celular mostra a página de documentos uma vez para cada pergunta respondida, até sair dela.
- Quem errou a profissão no cadastro não troca sozinho: o banco recusa a mudança (`private.apply_registry_rule`). A tela manda falar com uma pessoa.
- As páginas de Diarista e Passadeira, os dois atalhos da página inicial, ficam fora do Google: têm menos de 3 frases próprias em `catalog/policies.json` (`notes`), como manda `docs/arquitetura/seo-pwa.md`. Falta texto, não programa.
- O e-mail diz "Você recebeu uma proposta" e a tela diz "resposta". Trocar o assunto do e-mail exige publicar os modelos junto.

**Antes de abrir as corridas (O34, etapa 3).** As telas de corrida aberta foram percorridas e ainda têm pontos que travam:

1. O botão Voltar do celular apaga o pedido de corrida inteiro.
2. No meio da corrida, "Ajuda" abre a página antiga, com 23 alvos de toque, e "Ver marcadas e canceladas", em "Suas viagens", também.
3. A autorização da prefeitura só aparece na terceira pergunta do cadastro de motorista, sem "Ainda não tenho".
4. Preço e confirmação têm dois botões que parecem pedir; em 360 x 640 o botão azul some da tela.
5. Quando o destino não é encontrado, o campo fica mudo, e pergunta "Qual o número?" mesmo quando a pessoa já escreveu.
6. O motorista lê "Embarque: Minha posição" no lugar de um endereço.
7. Se o preço mudou e a pessoa saiu da tela, a volta abre a página antiga.
8. A página inicial não mostra que há uma corrida em andamento.
9. Com a localização bloqueada, o aviso manda liberar a permissão, mas fala em "registros" e não diz que dá para escrever o endereço.
10. A folha de emergência mostra dois botões para o 190 e usa "Tipo de ocorrência" e "Abrir ocorrência com o plantão".
11. O motorista aprovado não acha a própria tela e lê "turno" e "área de partida".
12. Quem quer dirigir, com a lista de espera ligada, só entra por "Já sou motorista".
13. O aviso "Endereços e mapa usam serviços de outras empresas" aparece em todas as etapas; basta na primeira.
14. Se a internet cai no meio da corrida, mudar a viagem, cancelar, ver o recibo e pedir ajuda ainda trocam a tela inteira por "Não deu para carregar", com o botão "Tentar de novo". As outras partes avisam no lugar (`lib/lazyPiece.ts`).

## Como foi conferido

| O que | Resultado |
|---|---|
| Suíte de testes do site | 7.113 testes passam, nenhum falha |
| Banco (pgTAP) da migração nova | 9 verificações; aplicar duas vezes não muda nada |
| Funções do servidor (Deno) | 143 testes, sem falha |
| Nove caminhos completos com navegador de verdade, em 390 x 844, em 360 x 640 e com "Letras e botões maiores" | 402 capturas, nenhum passo com problema |
| 47 endereços percorridos em 360 x 640 e em 390 x 844 | Nenhuma letra menor que 16 px (fora os nomes da barra de baixo, de 14 px) nem alvo de toque menor que 44 px, com os textos legais e a página de "Sem conexão" incluídos |
| Contraste, tela clara e escura, novas e antigas | Nenhuma falha |
| Internet que cai no meio: pedido, agenda, cadastro, termos, conta | A tela diz o que houve, tem "Tentar de novo" e volta sem perder o que foi escrito |
| Páginas prontas para buscadores | As mesmas 13.011 páginas e 1.358 endereços no mapa do site |
| Leitura das telas por cinco leitores independentes, cada um com um conferente | 100 pontos apontados e conferidos um a um. O que era do código foi consertado; o que ficou está em "O que ainda não está resolvido" |
| Leitura do código por quatro engenheiros independentes, cada um com um conferente | 31 pontos: 30 consertados, quase todos com teste, e 1 era decisão que faltava escrever ("Planejar vários serviços") |
| Sete leituras seguidas com respostas atrasadas de propósito: código, navegador de verdade e instruções de publicação | 105 pontos. Quase todos consertados, com teste; o que ficou está em "O que ainda não está resolvido". Os mais sérios: quem saía e voltava no meio do envio podia mandar o mesmo pedido duas vezes, e o orçamento de um cliente podia levar o telefone de outro ou ser escrito por cima do dele |
| Primeira carga com os dados reais da empresa | 192,7 kB, com limite de 194. Antes do conserto daria 194,6, e a publicação do site pararia com o banco já atualizado |

Não foi conferido: aparelho de verdade (iPhone e Android), leitor de tela de verdade e pessoas leigas. As rodadas com pessoas (O27) continuam valendo, agora para corrigir.
