# Fases 2 a 4: do primeiro serviço à decisão (O38)

Documento O38 · 30/12/2026 · de 18/01 a 28/03/2027. Continua o [kit da Fase 1](36-kit-fase-1.md). As regras da taxa e os textos do aceite e da conta quinzenal ficam no [O37](37-operar-sem-advogado.md).

> **Rascunho. Não é parecer jurídico.** Nada daqui foi enviado ou publicado. Troque o que está entre colchetes antes de usar.

**Regra.** Uma fase só começa quando o portão anterior fecha. Se não fechar na data, vale a resposta prevista, sem inventar outra.

| Fase | Datas | Portão | Se não fechar |
|---|---|---|---|
| 1. Oferta | 28/12 a 17/01 | 8 diaristas aprovadas e 15 conversas de nicho | Mudar a oferta à diarista ou reduzir para uma área e uma ocupação |
| 2. Vinte serviços sem taxa | 18/01 a 14/02 | 20 serviços, 30% de recompra e 5 profissionais aceitando a taxa | Levar a demanda para o nicho com a melhor resposta medida |
| 3. Cobrança | 15/02 a 14/03 | Comissão recebida, 50% dos segundos serviços com a taxa paga e disputas abaixo de 10% | Menos de 80% da taxa paga no prazo em 2 quinzenas: o dono reavalia a divisão no Pix |
| 4. Decisão | 15/03 a 28/03 | R$ 300 por mês de comissão, com alta de 30% no mês | Hibernar a custo zero ou buscar operador ou comprador |

R$ 300 de comissão são R$ 3.000 em serviços por mês: 15 serviços de R$ 200.

## 1. Fase 2: vinte serviços sem taxa

**Abrir para clientes** só com as 8 aprovadas. Antes, cada uma responde: dias livres nas próximas 2 semanas, até onde vai e preço.

**De onde vêm os pedidos, nesta ordem:** quem aceitou o teste nas conversas de nicho; moradores dos prédios que derem um "autorizo" novo para o Cartaz B (O36, seção 10); grupos com permissão do administrador; indicação de quem já usou. Nunca pacientes nem contatos da clínica. Sem anúncio pago.

A quem aceitou o teste:

```text
Oi, [NOME]! Você me disse que testaria uma limpeza. Já temos profissionais conferidas.
Faça o pedido aqui: https://workeasy.ia.br/pedido?servico=diarista
Elas respondem com o preço e você escolhe. O pagamento é direto a ela.
```

**WhatsApp** só para quem escreveu antes ou deu o número com permissão (O02, seção 5). Aos outros, fale pelo canal em que a conversa aconteceu.

**Rotina de cada pedido (cerca de 10 min):**

1. No mesmo dia, veja se alguém respondeu. Em 24 horas sem resposta, avise as aprovadas uma vez e conte a verdade ao cliente.
2. Um dia antes, confirme com as duas pessoas o horário e o endereço.
3. Depois, peça ao cliente que toque em "Sim, foi feito" no site. Isso abre a avaliação (DD245).
4. Anote na planilha de controle: data, código da profissional, código do cliente e valor. Sem nome nem telefone.
5. Sete dias depois, uma única mensagem de recompra.

Ao cliente, no dia seguinte:

```text
Oi, [NOME]! A limpeza foi feita como combinado?
Se sim, abra o atendimento no site e toque em "Sim, foi feito". Depois você pode dar a nota, boa ou ruim.
```

Sete dias depois:

```text
Oi, [NOME]! Quer marcar a próxima limpeza com a mesma pessoa? O pedido é pelo mesmo link: https://workeasy.ia.br/pedido?servico=diarista
Se não quiser mais mensagens, é só dizer.
```

**Trava.** Até 2 dias por semana na mesma casa. Acima disso, pode virar emprego doméstico (LC 150/2015, art. 1º).

**Aviso às profissionais no 15º serviço:**

```text
Oi, [NOME]! Já fizemos 15 dos 20 serviços sem taxa, somando todas as profissionais.
Depois do 20º, a taxa é de 10% de cada serviço concluído que veio pelo WorkEasy. O cliente continua pagando direto a você.
Leia o aceite abaixo e responda "aceito" se concordar. Se não quiser, tudo bem: não marcamos novos serviços com taxa para você.
```

Envie junto o texto "Aceite da profissional" do O37, seção 5.

## 2. Fase 3: cobrar a cada 15 dias

**Antes da primeira conta, os três:** 20 serviços confirmados, resposta do contador sobre a nota e o imposto, e aceite escrito de cada profissional. `commission_enabled` e `escrow_enabled` continuam desligadas.

| Dia | O que fazer |
|---|---|
| 1 (dias 1º e 16) | Fechar a lista na planilha, aba "Conta quinzenal". Tirar o que o cliente não confirmou e o que está em disputa |
| 1 | Mandar a conta a cada profissional (texto no O37, seção 5), com vencimento em 5 dias |
| 6 | Vencimento. Anotar o que entrou |
| 13 | Venceu há 7 dias: um lembrete e uma conversa. Novos pedidos param até acertar; os marcados seguem |
| 15 | Calcular quanto foi pago no prazo. Abaixo de 80% em 2 quinzenas, o dono reavalia a forma de cobrar |

Lembrete, uma vez:

```text
Oi, [NOME]! A taxa de [DATA] a [DATA], de R$ [Y], venceu em [DATA]. Aconteceu alguma coisa?
Se algum serviço da lista estiver errado, me diga. Os que você já marcou continuam.
```

Sem multa, juros ou exposição do nome.

**Taxa menor que 10%** só entra em teste na recorrência se menos de 50% dos segundos serviços tiverem a taxa paga.

## 3. Fase 4: decidir

Em 28/03/2027, olhe três números: comissão recebida em 30 dias, alta sobre os 30 dias anteriores e horas do dono por semana.

| Resultado | Decisão |
|---|---|
| R$ 300 ou mais, com alta de 30% | Continuar e abrir a segunda frente com o nicho medido |
| Só um dos dois | O portão não fechou: vale a linha de baixo, salvo decisão nova do dono com número |
| Nenhum | Hibernar a custo zero ou buscar operador ou comprador |

**Hibernar:** avisar profissionais e clientes, concluir o que está marcado, parar novos pedidos e guardar os registros. Mudar a produção pede o "sim" do dono.

## 4. Quando parar em qualquer fase

Notificação oficial, acidente, furto, pedido de vínculo ou vazamento de documento: pausar cobrança e novos pedidos e seguir o O37, seção 4.
