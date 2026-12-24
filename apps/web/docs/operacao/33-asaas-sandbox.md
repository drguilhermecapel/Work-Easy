# Provar as cobranças no Asaas Sandbox

O Sandbox é uma conta de teste do Asaas: nada ali é dinheiro de verdade. Este roteiro prova, com o Asaas
respondendo, o que hoje só foi provado com respostas simuladas (DD220 e DD222). Não toca em produção.

## O que o dono faz (cerca de 15 minutos, R$ 0)

| # | Passo | Atenção |
|---|---|---|
| 1 | Criar uma conta em `sandbox.asaas.com` | É separada da conta real, mesmo que você já tenha uma |
| 2 | No menu do usuário, abrir Integrações e gerar uma chave de API | Ela aparece uma vez só. Guarde no seu gerenciador de senhas |
| 3 | Cadastrar uma chave Pix na conta de teste, se o menu oferecer | O QR Code pode depender dela |
| 4 | No menu do ambiente de nuvem, na barra de título da sessão do Claude Code: Editar, Segredos de rede (Network secrets). Host `api-sandbox.asaas.com`, cabeçalho `access_token`, sem palavra antes da chave, e a chave no campo do valor | **Nunca cole a chave na conversa, no GitHub ou em e-mail** |
| 5 | Avisar na conversa: "chave pronta" | O teste roda em seguida |

Não use a chave da conta real. O teste só fala com o endereço do Sandbox e recusa chave de produção.

## O que o teste confere

`scripts/check-asaas-sandbox.ts` usa o mesmo código de cobrança da produção, com banco em memória e dados fictícios.

| Item | Passa quando |
|---|---|
| Conta | A chave é aceita e existe uma segunda carteira para o repasse |
| Pix | A cobrança sai com repasse e QR Code, e pedir de novo mostra a mesma |
| Procura | O Asaas responde à busca por referência no formato esperado |
| Resposta perdida | Depois da espera, a sobra é removida e fica uma cobrança só |
| Perdida e paga | O sistema recusa cobrar de novo |
| Troca de forma | Ao trocar Pix por boleto, só o boleto fica aberto |

Ao terminar, ele remove as cobranças de teste abertas. As pagas ficam na conta de teste.

```bash
node --experimental-transform-types scripts/check-asaas-sandbox.ts
```

A chave vem de `ASAAS_SANDBOX_API_KEY`. Com o segredo de rede gravado, o valor dessa variável pode ser fictício: a rede troca pelo verdadeiro (`NODE_USE_ENV_PROXY=1`). Se o Asaas recusar criar a segunda conta, crie outra conta de teste e
informe a carteira dela em `ASAAS_SANDBOX_WALLET_ID`.

## O que este teste não prova

- **Aviso de pagamento (webhook):** precisa do ambiente de ensaio publicado (`32-ambiente-de-ensaio.md`).
- **A espera de 3 minutos no banco:** é provada no teste de banco `261_charge_claims.test.sql`; aqui ela é encurtada.
- **Cobrança feita pelo profissional na conta dele:** usa as mesmas funções, mas não é exercida aqui.
- **Repasse para a chave Pix do profissional (QT-12):** está coberto só por testes com Asaas simulado. Antes de ligar `provider_payout_enabled`, faça um repasse no Sandbox pela tela Ganhos. Confira também se a conta exige confirmação por SMS ou aplicativo para transferências por API: com ela, o pedido fica parado.
- **Produção:** sucesso no Sandbox não garante a conta real. Continua valendo pagar e conciliar 1 Pix de R$ 1,00.
