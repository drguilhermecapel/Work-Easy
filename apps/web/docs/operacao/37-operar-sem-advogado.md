# Operar sem gastar com advogado (O37)

Documento O37 · 26/12/2026. O dono decidiu não gastar com advogado. Este documento diz o que isso permite, o que continua parado e quais canais gratuitos usar.

> **Não é parecer jurídico.** Reduz risco, não elimina. As fontes abaixo foram lidas em resumo de busca, quase todas secundárias; o texto oficial não foi conferido nesta data.

## 1. O que muda

| Etapa | Sem advogado | Por quê |
|---|---|---|
| Recrutar e aprovar diaristas | Segue | Não envolve dinheiro de terceiros |
| 20 serviços sem taxa, com pagamento direto | Segue | O cliente paga a profissional; nada passa pelo WorkEasy |
| Receber 10% | Taxa quinzenal, escolhida em 26/12/2026 (DD244, seção 3) | O dinheiro do serviço não passa pelo WorkEasy |
| Pagamento retido na conta da plataforma | Não pode | O Asaas respondeu por escrito em 31/12/2026 que não autoriza receber na conta da plataforma para repassar depois. O banco recusa ligar (DD257) |
| Abrir conta de recebimento para a profissional | Fechado até o dono ligar | Nesta fase o pagamento é direto. Cada conta aberta é cobrada pelo Asaas e a primeira inicia a avaliação de 60 dias (DD258) |
| Trava de 2 dias por semana na mesma casa | Fica | Não desligar |

## 2. As 5 perguntas, com o que há de graça

| Pergunta | O que as fontes indicam | Prática até prova em contrário | Certeza |
|---|---|---|---|
| **Respondemos junto com a profissional?** (1) | A responsabilidade da plataforma não é automática, mas pesa ter lucro, intermediar o pagamento e oferecer selo de confiança ([Conjur](https://conjur.com.br/2026-fev-20/marketplaces-e-responsabilidade-solidaria-limites-normativos-a-equiparacao-automatica-no-cdc-2/)) | Agir como se pudéssemos responder: atender toda reclamação, não prometer garantia, dizer quem presta o serviço | Média |
| **Somos instituição de pagamento?** (2) | As fontes divergem. O ponto sensível é movimentar dinheiro de terceiros ([Resolução BCB 150](https://www.normasbrasil.com.br/norma/?id=421572)) | Não receber o dinheiro do serviço | Baixa |
| **O decreto do SAC vale?** (4) | Plataformas de intermediação teriam de apresentar o modelo de atendimento à Senacon, no prazo que ela definir. Um comentário diz que as regras operacionais não se aplicam a elas ([CGM](https://cgmlaw.com.br/novo-decreto-do-sac-decreto-no-13-135-2026-o-que-muda-no-atendimento-ao-consumidor-e-o-que-revisar-antes-de-2-de-novembro/)). Não achei dispensa por porte | Canal humano, horário na tela, resposta em até 5 dias corridos, registro de cada reclamação | Média |
| **Há risco de vínculo doméstico?** (7) | O critério é mais de 2 dias por semana na mesma casa, somado a trabalho contínuo, pessoal e subordinado ([resumo da LC 150](https://calculojuridico.com.br/empregado-domestico/)). Nada achado sobre plataformas | Trava de 2 dias. A profissional define preço e agenda e recusa sem punição | Alta para o limite de dias; baixa para o papel da plataforma |
| **Podemos pedir antecedentes?** (9) | O TST, no Tema 1, aceita a exigência quando a função pede confiança especial e cita empregados domésticos ([CNI](https://conexaotrabalho.portaldaindustria.com.br/noticias/detalhe/trabalhista/-geral/tst-e-legitima-exigencia-de-certidao-de-antecedentes-criminais-no-processo-admissional-desde-que-justificada-pela-natureza-da-atividade-ser-exercida/)). O caso trata de emprego, não de autônoma em plataforma | Pedir com consentimento, só pelo app, sem mostrar o conteúdo ao cliente. Com anotação: não recusar sozinho nem aprovar; deixar em espera | Média |

## 3. A escolha do dono: como receber os 10%

| | A. Taxa quinzenal (recomendada) | B. Divisão no Pix | C. Pagamento retido (PR 270) |
|---|---|---|---|
| Como funciona | O cliente paga a profissional. A cada 15 dias ela paga ao WorkEasy 10% dos serviços concluídos | O Pix entra na conta do WorkEasy no Asaas e é dividido | O valor fica na conta do WorkEasy até o cliente confirmar |
| Dinheiro de terceiros | Nenhum | Passa pela conta | Fica guardado |
| Código novo | Nenhum para começar: cobrança manual | Pronto, desligado | Pronto, desligado; o banco recusa ligar |
| Fraqueza | Ela pode não pagar; exige lembrar | A pergunta 2 fica sem resposta | Idem, com risco maior |
| Falta antes de ligar | Profissionais de acordo e contador dizer como emitir a nota | Contrato de BaaS com o Asaas e registro do risco assumido (resposta escrita de 31/12/2026: a cobrança sai pela subconta da profissional, com a parte do WorkEasy no split) | **Descartada:** o Asaas não autoriza |

**Portões que continuam valendo.** B e C só descontam os 10% com `commission_enabled` ligada. Para isso, [DECISOES](../DECISOES.md), seção 4, exige parecer escrito e 20 serviços pagos pelo app, entre outras condições, e os 20 da fase sem taxa são pagos direto e não contam. A escolha do dono ou a resposta do Asaas não substitui esses portões: seria preciso uma decisão nova que mude a regra.

**Por que A.** O WorkEasy recebe só o que é dele, então o fato que gera a pergunta 2 deixa de existir. O custo é a inadimplência, e com 8 profissionais ela se mede em um mês. Com 20 serviços de R$ 200, a exposição total é de R$ 400.

**Regras de A.**
1. Só entram serviços que o cliente confirmou. Serviço não pago ou em disputa fica fora.
2. O aceite é por escrito, antes do primeiro serviço com taxa.
3. Venceu há 7 dias: um lembrete e uma conversa. Novos pedidos param até acertar; os marcados seguem.
4. Sem multa, juros ou exposição do nome.
5. **Medida:** se menos de 80% do valor for pago no prazo em 2 quinzenas, reavaliar B.

**Escolha do dono em 26/12/2026: A** ([DD244](../DECISOES.md)). `commission_enabled` e `escrow_enabled` continuam desligadas.

**Antes da primeira conta:** 20 serviços concluídos na plataforma, resposta do contador sobre a nota e o imposto e aceite escrito de cada profissional (textos na seção 5).

**Registro.** O serviço pago direto não aparece como pago no painel. A avaliação abre quando o próprio cliente toca em "Sim, foi feito" (DD245); enquanto o pagamento for direto, a profissional não ativa o recebimento pelo app, porque com ele ativo o botão "Começar" espera o Pix. Desde a DD258 o app não oferece essa ativação: diz que o cliente paga direto a ela. Anote cada um na planilha do funil: data, profissional, valor e confirmação do cliente. É dessa lista que saem a contagem dos 20 e a conta quinzenal.

## 4. Quando parar

Pausar cobrança e novos pedidos, e falar com um advogado mesmo pagando, se houver:

- notificação do Procon, da Senacon, do Banco Central, do Ministério Público ou da Justiça;
- acidente, furto ou agressão em um serviço;
- pedido de vínculo de emprego;
- vazamento de documento ou certidão.

Nesses casos, o prazo perdido costuma custar mais do que a consulta.

## 5. Textos prontos (nenhum foi enviado)

**Asaas: respondido por escrito em 31/12/2026, não reenviar.** O texto fica como registro do que foi perguntado:

```text
Olá! Sobre o protocolo [PROTOCOLO]: somos uma plataforma que conecta clientes a profissionais autônomas de limpeza.
1. Na cobrança com split para a subconta da profissional, quem é o recebedor perante o Banco Central: vocês, nós ou ela?
2. Nós precisamos de alguma autorização ou cadastro para usar o split?
3. O contrato permite manter o valor na nossa conta até o cliente confirmar o serviço e só depois repassar por Pix?
Peço a resposta por escrito, com o trecho do contrato ou da norma.
```

**Sebrae-SP (0800 570 0800), orientação gratuita.** Confirme se há atendimento jurídico hoje; a página que o cita é de 2017.

```text
Tenho uma empresa que conecta clientes a diaristas autônomas. Vocês têm orientação jurídica gratuita?
Quero revisar o aceite da profissional e a cobrança de uma taxa quinzenal de 10%.
```

**Contador.** A pergunta 1 foi respondida: a empresa pode fazer essa atividade (resposta por WhatsApp, informada pelo dono em 30/12/2026; o texto não está no repositório). Faltam a 2 e a 3, antes da primeira conta:

```text
Vamos cobrar das profissionais uma taxa de intermediação de 10%, a cada 15 dias. O dinheiro do serviço não passa por nós.
1. A atividade cabe no CNPJ atual ou precisa de CNAE novo ou de outra empresa?
2. Qual nota emitir, para quem e com qual imposto?
3. Isso muda o valor que pago a vocês por mês?
```

**Aceite da profissional:**

```text
Eu defino meu preço, meus dias e quais pedidos aceito.
O cliente paga direto a mim.
Depois dos 20 primeiros serviços do WorkEasy, pago 10% de cada serviço concluído que veio pelo WorkEasy.
Recebo a conta a cada 15 dias, com a lista dos serviços, e posso contestar.
Posso sair quando quiser, pagando só o que já foi concluído.
```

**Conta quinzenal:**

```text
Oi, [NOME]! De [DATA] a [DATA] você concluiu [N] serviços pelo WorkEasy, no total de R$ [X].
A taxa de 10% é R$ [Y]. Pix: [CHAVE DA EMPRESA], até [DATA].
Lista: [SERVIÇOS]. Se algo estiver errado, me diga antes de pagar.
```
