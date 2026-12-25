# Passo a passo para abrir as corridas (O34)

Documento O34 · 25/12/2026. Versão curta, para o dono. O detalhe de cada ato fica em [O18](18-pacote-de-ativacao.md).

> **Rascunho de trabalho. Não é parecer jurídico.** As regras da Prefeitura foram conferidas por busca, sem abrir o texto oficial. O CMUV e o advogado confirmam a redação em vigor.

**Situação.** O programa está pronto para ensaio e a rede está desligada. Faltam atos com terceiros. Nenhuma corrida, nem de teste com passageiro real, antes da aprovação no Diário Oficial, do seguro e dos contratos.

## A conta, antes de gastar

Com 10% de comissão e cerca de R$ 1,99 de tarifa por Pix recebido, paga pelo Work Easy:

| Corrida | Comissão | Depois do Pix |
|---|---|---|
| R$ 12 | R$ 1,20 | −R$ 0,79 |
| R$ 20 | R$ 2,00 | R$ 0,01 |
| R$ 30 | R$ 3,00 | R$ 1,01 |
| R$ 50 | R$ 5,00 | R$ 3,01 |

Fora da conta: seguro, preço público municipal (se cobrado), plantão, impostos e outras tarifas do Asaas. Se o plantão custar R$ 2.600 por mês, como no exemplo do [modelo financeiro](09-modelo-financeiro.md), seriam cerca de 2.575 corridas de R$ 30 por mês só para pagá-lo. Um serviço de R$ 200 deixaria R$ 18,01 com a mesma comissão, que nos serviços está desligada hoje.

**Conclusão.** A etapa 1 custa R$ 0 e responde se vale seguir. Nada pago antes do portão 1. Os serviços podem render antes das corridas.

## Etapas

| Etapa | O que fazer | Custo | Passa quando |
|---|---|---|---|
| 1. Perguntar | Enviar os textos A, B e C; conferir a empresa com o contador | R$ 0 | Portão 1 |
| 2. Regularizar | Advogado, pedido de credenciamento, selo de acessibilidade, contrato do Asaas | Honorários e taxas, a cotar | Aprovação publicada no Diário Oficial |
| 3. Preparar | Segunda pessoa, seguro contratado, motoristas conferidos, aplicativo em celulares reais | Seguro e plantão, a cotar | Portão 3 |
| 4. Abrir pequeno | Uma região, um horário, carro comum, Pix, até 100 pessoas, 4 semanas | Teto a aprovar; a proposta é de até R$ 5.000 | Metas da fase 5 do [plano](26-plano-leigo-corrida-mundo.md) |

### Etapa 1. Perguntar

1. Confira com o contador se o **objeto social** no contrato da empresa fala em intermediação de transporte por aplicativo. O credenciamento exige objeto compatível. Mudar o objeto pode ter custo: peça o valor antes.
2. Envie o texto A ao CMUV, o comitê da Prefeitura que credencia os aplicativos.
3. Envie o texto B a 3 corretoras.
4. Envie o texto C ao gerente do Asaas.
5. Anote as datas e as respostas em lugar privado. Este repositório é público.

**Portão 1, a sua decisão.** Siga só com estas quatro respostas:

- a empresa pode pedir o credenciamento, e quais são as taxas;
- existe seguro para o porte inicial, com preço;
- o Asaas aceita dividir o Pix com cada motorista;
- a conta acima fecha com os valores reais, ou você aceita por escrito o prejuízo máximo do teste.

Se uma faltar, as corridas esperam e o esforço vai para os serviços.

### Etapa 2. Regularizar

1. Contrate o advogado e envie o [pacote de perguntas](../juridico/15-pacote-enxuto-para-parecer.md). Para corrida valem a 11, a 12 e a 13. A 14 não precisa mais de resposta: os outros aplicativos saíram do site.
2. O advogado protocola o pedido no CMUV. **Protocolo não autoriza corrida.** Só a aprovação publicada autoriza.
3. Peça o Selo de Acessibilidade Digital do site e do aplicativo.
4. Combine com a Prefeitura o envio dos dados das corridas. O programa que envia só é concluído com o formato que ela informar.
5. Assine o contrato do Asaas e feche o termo do motorista.

### Etapa 3. Preparar

**Antes de chamar motoristas**, ligue "Mobilidade no site" em `/admin/ligado`. Desde 25/12/2026 o site não fala de corridas (DD238): com essa chave desligada, `/motorista` e `/corridas` abrem a página inicial.

1. **Segunda pessoa.** Ligar as corridas exige duas pessoas: uma propõe e a outra aprova. Ela também é a reserva do plantão.
2. **Seguro.** Apólice em vigor que cubra cada motorista, cada carro e a região.
3. **Motoristas.** Meta de 15 aprovados, com 5 disponíveis em cada horário. Antes do convite, ligue a lista de espera de motoristas em `/admin/ligado`: ela está desligada. Confira os documentos de cada um pela lista que o CMUV confirmar.
4. **Celulares.** Teste com um Android e um iPhone de verdade, pelo [roteiro do O18](18-pacote-de-ativacao.md#3-roteiro-do-ensaio-em-aparelhos-físicos).
5. **Pagamento.** Teste cobrar, dividir e devolver, com o Asaas.

**Documentos do motorista e do carro, a confirmar com o CMUV antes de pedir a qualquer pessoa:**

| Item | O que se sabe hoje |
|---|---|
| CNH B ou superior com EAR (atividade remunerada) | Lei federal |
| Certidão negativa de antecedentes e inscrição no INSS | Lei federal |
| Licenciamento do carro (CRLV) e seguro de passageiros | Lei federal |
| CONDUAPP (cadastro do motorista) e CSVAPP (certificado do carro) | Regra municipal |
| Curso obrigatório | Decisão judicial atingiu essa exigência; confirmar |
| Idade máxima do carro | Fontes em conflito (8 ou 10 anos); confirmar |

**Portão 3.** Aprovação publicada, apólice, contratos, celulares testados, duas pessoas no plantão, 15 motoristas e teto de gasto aprovado. Faltou um, não abre.

### Etapa 4. Abrir pequeno

A chave fica em `/admin/corridas/liberacao`. Uma pessoa propõe e a outra aprova. Desligar vale na hora. O botão de corrida da página inicial, do menu e da barra de baixo aparece sozinho, até 5 minutos depois de abrir. Ao fechar, ele some no mesmo prazo. A primeira corrida segue o [roteiro do O18](18-pacote-de-ativacao.md#4-runbook-da-primeira-corrida-real).

Pare novas corridas se faltar plantão, vencer a apólice, houver diferença de dinheiro ou ocorrer incidente grave.

## Textos prontos

Troque o que está entre colchetes.

### Texto A. Prefeitura (CMUV)

Para `cmuv.credenciamento@prefeitura.sp.gov.br`, canal publicado pelo CMUV.

```text
Assunto: Orientação para credenciar aplicativo de transporte de passageiros por automóvel (OTTC)

Prezados,

Represento a [RAZÃO SOCIAL], CNPJ [CNPJ], responsável pela plataforma Work Easy. Queremos solicitar o credenciamento como OTTC para transporte individual privado de passageiros por automóvel, em São Paulo. Não faremos transporte por motocicleta. A plataforma não está operando corridas.

Peço, por favor:

1. As normas em vigor para automóvel, o formulário e a lista atual de documentos da empresa.
2. Se há exigência de capital social e de texto específico no objeto social.
3. Os valores de credenciamento, o preço público por quilômetro e eventuais garantias.
4. O prazo de análise, a validade e a forma de renovação.
5. Os seguros exigidos e as coberturas mínimas.
6. As exigências atuais para motorista e veículo: CONDUAPP, CSVAPP, curso, vistoria, idade do veículo e identificação.
7. Como e quando apresentar o Selo de Acessibilidade Digital.
8. O formato, a frequência e o contato técnico para envio de dados das viagens.
9. Quais exigências estão suspensas por decisão judicial.

Atenciosamente,
[NOME]
[TELEFONE]
```

### Texto B. Corretora de seguros

```text
Assunto: Cotação de seguro para aplicativo de transporte de passageiros em São Paulo

Olá,

A [RAZÃO SOCIAL] prepara um aplicativo de transporte de passageiros por automóvel em São Paulo. Ainda não operamos. O início previsto é de 15 motoristas com veículos próprios, em uma região da cidade.

Peço cotação com:

1. Acidentes pessoais de passageiros, danos a terceiros e cobertura do motorista, com valores e exclusões.
2. Cobertura na espera, no caminho até o passageiro, no embarque, na viagem e no desembarque.
3. Preço por mês, por motorista ou por viagem, valor mínimo e prazo do contrato.
4. Como incluir e retirar motoristas e veículos.
5. Canal de sinistro e horário de atendimento.
6. Documentos necessários e se a contratação depende do credenciamento na Prefeitura.

Atenciosamente,
[NOME]
[TELEFONE]
```

### Texto C. Asaas

```text
Olá. Sou responsável pela conta da [RAZÃO SOCIAL], usada pela plataforma Work Easy.

Queremos receber corridas de passageiros por Pix, com divisão automática: 90% para o motorista e 10% para a plataforma. Ainda não operamos corridas.

1. A conta e o contrato atuais permitem essa atividade?
2. Cada motorista precisa de subconta? Quais documentos e qual o custo?
3. Qual a tarifa por Pix recebido, por divisão e por saque? Há preço melhor para cobranças de R$ 12 a R$ 50?
4. Quem paga a tarifa e quem responde por devolução depois do repasse?
5. Há limite de subcontas ou de valor até a homologação?
6. Qual o procedimento e o prazo para homologar em produção?

Podem responder por escrito, por favor?
```

### Texto D. Segunda pessoa

Só depois do portão 1.

```text
Oi, [NOME]. Estou preparando as corridas do Work Easy e preciso de uma pessoa de confiança para duas tarefas: conferir e aprovar comigo as mudanças importantes e ser reserva no plantão, em horários combinados.

Ainda não abrimos e não há data. Antes de começar, combinamos por escrito as horas, a remuneração e o sigilo. Podemos conversar?
```

### Texto E. Motoristas

Só depois do portão 1 e com a lista de espera ligada. Entregue pessoalmente ou responda a quem procurar o Work Easy; não mande mensagem para quem não procurou.

```text
O Work Easy está formando uma lista de motoristas interessados em São Paulo. As corridas ainda não abriram e não há data nem promessa de ganhos. A comissão prevista é de 10% por corrida.

Para entrar na lista, acesse workeasy.ia.br/motorista, toque em "Já sou motorista" e entre com o seu e-mail. Depois, diga sua cidade e se tem carro. Não envie documentos agora.
```

## Fontes

- [Resoluções do CMUV](https://prefeitura.sp.gov.br/web/mobilidade/w/participacao_social/conselhos_e_orgaos_colegiados/301017). A Resolução 38/2025 trata de motocicleta. Para automóvel, a base é a [Resolução 1/2016 consolidada](https://legislacao.prefeitura.sp.gov.br/resolucao-comite-municipal-de-uso-do-viario-cmuv-1-de-12-de-maio-de-2016/consolidado), com alterações posteriores.
- [Decreto municipal 56.981/2016](https://legislacao.prefeitura.sp.gov.br/decreto-56981-de-10-de-maio-de-2016/consolidado) e [Lei federal 12.587/2012](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2012/lei/l12587.htm), arts. 11-A e 11-B, já conferidos em [juridico/13](../juridico/13-rede-direta-de-motoristas.md#habilitação-em-são-paulo).
- O PLP 152/2025, que muda as regras de motoristas de aplicativo, ainda tramitava nas fontes encontradas. Conferir antes do portão 1: [tramitação na Câmara](https://www.camara.leg.br/proposicoesWeb/prop_mostrarintegra?codteor=3109660&filename=Tramitacao-PLP+152%2F2025).
