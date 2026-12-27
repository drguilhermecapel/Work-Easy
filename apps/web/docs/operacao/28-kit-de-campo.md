# Kit de campo do recrutamento (O28)

Documento O28 · plano LO-07 · 21/12/2026. Uma página para levar ao campo. Regras completas, roteiros longos e conformidade ficam no [O02](02-recrutamento-de-prestadores.md).

> **Rascunho para revisão de advogado. Não é parecer jurídico.** Os números de meta são `[estimativa]` de trabalho, não dado medido.

**Meta.** 8 diaristas e 5 passadeiras aprovadas, de qualquer lugar da cidade de São Paulo ou da região metropolitana (DD246). Quanto mais perto umas das outras elas estiverem, mais rápido o cliente é atendido. É a partida da Fase 4 (O08, adendo LO-02). Gasto com anúncio ou lista: R$ 0 (D11).

## 1. Um link por canal

O QR e a mensagem levam a pessoa à página "Quero trabalhar" com o código do canal. O app guarda o código por 30 dias no aparelho e o grava uma vez, quando o cadastro é criado. O admin mostra a origem na fila de análise; a consulta Q17 do `kpis.sql` conta cadastros e aprovados por canal.

| Canal (O02, seção 4) | Link do QR | Código no texto do WhatsApp |
|---|---|---|
| 1. Indicação | `[SITE]/para-profissionais?origem=indicacao` | IND |
| 2. Portaria, zelador ou síndico | `[SITE]/para-profissionais?origem=portaria` | POR |
| 2. Comércio do bairro | `[SITE]/para-profissionais?origem=comercio` | COM |
| 3. Grupo do bairro | `[SITE]/para-profissionais?origem=grupo-bairro` | GRU |
| 4. Escola de formação | `[SITE]/para-profissionais?origem=escola` | ESC |
| 5. CATe ou Sebrae | `[SITE]/para-profissionais?origem=cate-sebrae` | CAT |
| 7. Perfil público, um a um | `[SITE]/para-profissionais?origem=perfil-publico` | PER |

O canal 6 (profissionais regulamentados) e o 8 (sites de vagas) não entram: diarista e passadeira não têm conselho, e "vaga" sugere emprego. Gere o QR a partir do link, sem encurtador.

**WhatsApp.** O cartão também traz um link que abre a conversa com a mensagem pronta; quem escreve primeiro é a pessoa, nunca nós:

`https://wa.me/[WHATSAPP DA OPERAÇÃO]?text=Quero%20saber%20do%20cadastro%20de%20diarista%20(POR)`

Troque `POR` pelo código do canal. Ao fazer o cadastro assistido de quem chegou por WhatsApp, abra o link do mesmo canal antes de criar o cadastro.

## 2. Cartão (frente e verso, 9 × 5 cm)

```text
VOCÊ É DIARISTA OU PASSADEIRA EM SÃO PAULO OU REGIÃO?

Receba pedidos de clientes pelo WorkEasy e escolha quais responder.
Você define seu preço e seus dias. Cadastro gratuito, sem mensalidade.
Quando a cobrança começar, a taxa é de 10% de cada serviço concluído que veio pelo WorkEasy, avisada antes.

Não é vaga de emprego. Não garantimos quantidade de pedidos.
Pedimos documento e antecedentes, só pelo app.

[QR do canal]   ou WhatsApp: [link wa.me do canal]
[RAZÃO SOCIAL] · CNPJ [CNPJ] · [E-MAIL DO SAC]
```

## 3. Roteiro de 60 segundos

1. "Oi, eu sou do WorkEasy, um site de pedidos de limpeza." (10 s)
2. "Quem trabalha recebe pedidos de São Paulo e região, escolhe quais responder e põe o próprio preço." (15 s)
3. "O cadastro é de graça e sem mensalidade. Peço documento e antecedentes pelo próprio app." (15 s)
4. "Não é emprego e não prometo quantidade de pedidos. Quer que eu deixe o cartão?" (10 s)
5. Se a pessoa quiser agora: cadastro assistido (seção 4). Se não: entregue o cartão e não peça o telefone. (10 s)

Com porteiro, zelador ou comerciante: peça autorização para deixar cartões e peça que entregue o cartão a quem conhece. Nunca peça o telefone de outra pessoa.

## 4. Cadastro assistido (cerca de 15 minutos)

A pessoa faz no próprio celular, com você ao lado. Você não digita senha, código nem documento por ela.

1. Ela lê o QR do canal no próprio celular (assim a origem fica gravada).
2. Ela cria a conta com o e-mail dela e digita o código que chegou.
3. Ela preenche o cadastro: nome, ocupação, bairro ou cidade onde está e foto do documento pela câmera do app.
4. Diga a data prevista de resposta que aparece na tela e como ela será avisada.
5. Anote na planilha do O02 (seção 13): data, canal, minutos gastos. Nada de foto ou cópia de documento fora do app.

## 5. Meta por semana e por canal `[estimativa]`

| Canal | Ação por semana | Cadastros esperados por semana |
|---|---|---|
| Indicação | Pedir a cada aprovada que repasse o seu contato a quem confia | 1 |
| Portaria e comércio | 6 locais novos com autorização | 1 a 2 |
| Grupo do bairro | 1 postagem única em grupo que permite ou com autorização do administrador | 0 a 1 |
| Escola | 1 escola contatada (mural ou conversa de 15 minutos com a turma) | 0 a 1 |
| CATe ou Sebrae | 1 contato por mês, sem alegar parceria | 0 |
| Perfil público | 5 mensagens, no canal de contato profissional que a pessoa publica; nunca WhatsApp primeiro | 0 a 1 |
| **Total** | 2 saídas de campo de 2 horas | **2 a 4** |

Com metade dos cadastros aprovada, as 8 diaristas chegam em 4 a 8 semanas. Revise toda sexta: Q17 por canal e as horas de cada canal na planilha. **Custo por aprovado em horas** = horas do canal ÷ aprovados do canal. Corte o canal que passar de 3 horas por aprovado por 2 semanas.

## 6. Regras que não mudam

- Nunca usar contatos ou pacientes da clínica (O02, seção 12.9).
- Primeira mensagem de WhatsApp só se a pessoa escreveu antes ou deu o número com permissão (O02, seção 5).
- Nada de lista comprada, anúncio pago ou venda de contato (D11).
- Documentos só pelo app.
- Farmácia fica fora dos locais de cartão e cartaz (ficha LO-07).
- Meta de origem: 90% dos cadastros novos com origem registrada (Q17).
