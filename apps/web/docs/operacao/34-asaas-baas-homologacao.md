# Adequação Asaas BaaS — proposta não homologada (31/12/2026)

**Estado:** preparação de código e evidências. Não é contrato, aprovação regulatória, autorização para cobrança, subconta, split ou transferência. Sem alterações em chaves, flags financeiras, migrações, PSP ou rotinas de pagamento.

## Escopo inicial
Marketplace de serviços. Modelo direto tomador: o Work Easy integra a API e o prestador financeiro é o Asaas. Taxa da plataforma, quando autorizada pelos portões comerciais e aceita, é pela intermediação dos serviços, não tarifa financeira. Não estender o piloto a linhas de negócio não homologadas.

## Evidências
- Selo hospedado no CDN do Asaas, versão positiva em fundo branco: criação de conta, chave Pix, ganhos, cobrança, QR/Pix do cliente e repasse.
- Suporte financeiro identificado nas mesmas telas. Revisar comprovantes, comunicações, demais telas de produto e outras linhas (incluindo mobilidade, se incluída no escopo); não declarar a conformidade global com base no primeiro patch.
- Capturar a tela de criação de subconta em ambiente de homologação autorizado sem CPF, e-mail, telefone, chaves, QR Pix real ou qualquer dado real.
- Validar os cabeçalhos: somente CDN /selos/ no img-src; referrer com origem, sem caminhos ou parâmetros; testar desktop e web e a resposta da CDN no domínio final.
- Checklist oficial: enviar somente após evidências reais e validação das respostas, especialmente faturamento histórico e responsabilidade financeira. Não usar prints fabricados ou afirmar aprovação.
- Aguardar o contrato BaaS e checklist de Segurança da Informação; confirmar com o Asaas a ordem de avaliação e da primeira subconta.

## Cláusula candidata (revisão do jurídico e Asaas; não publicar como vigente)

**Prestação de Serviços Financeiros**

Os serviços financeiros e de pagamentos disponibilizados por meio da presente plataforma, incluindo abertura e manutenção de conta de pagamento, processamento de transações, emissão de boletos, transferências, pagamentos e demais movimentações de valores, são prestados pelo ASAAS GESTÃO FINANCEIRA INSTITUIÇÃO DE PAGAMENTOS S.A., instituição de pagamento autorizada a funcionar pelo Banco Central do Brasil.

A [RAZÃO SOCIAL DA TOMADORA A CONFIRMAR] atua exclusivamente como integradora tecnológica e distribuidora da experiência do produto, não sendo instituição financeira ou de pagamento, nem realizando intermediação financeira em nome próprio.

O cliente declara ciência de que o relacionamento financeiro/de pagamentos e a responsabilidade regulatória pelos serviços acima descritos são do ASAAS GESTÃO FINANCEIRA S.A., nos termos da regulamentação vigente.

**Bloqueio antes de publicar a cláusula:** hoje os termos e a interface descrevem pagamento guardado na conta Work Easy e repasse após confirmação/7 dias. Confirmar se a retenção e liberação são permitidas neste modelo e quais mecanismos do PSP são aplicáveis; resolver a divergência entre código, termos e realidade financeira. Não alterar apenas o texto para mascarar o fluxo. Depois da revisão, atualizar os Termos de Uso, do Prestador, SAC, comprovantes e versões de consentimento de forma coerente; preservar o histórico.

## Portões obrigatórios antes de ativar
1. Homologação regulatória ou autorização explícita da fase de avaliação e sequência escrita do Asaas.
2. Confirmar custos e autorização do titular; validar identidade e dados reais exclusivamente no fluxo aprovado, sem conta artificial de produção.
3. Validar onboarding BaaS: onboardingUrl/documentos, status KYC, confirmação de dados, rejeição, webhook autenticado e não exposição da chave. Não confundir criação via API com aprovação; a jornada existente precisa distinguir conta criada de aprovação geral pelo Asaas. Após a criação aguardar o intervalo documentado, consultar documentos pendentes, encaminhar o titular ao link quando presente, e validar eventos de aprovação antes de liberar as operações. Referência: https://docs.asaas.com/docs/onboarding-e-envio-de-documentos-via-link.
4. Revisar split em centavos: tarifa debitada onde a cobrança nasce; garantir a remuneração combinada, idempotência, conciliação e bloqueios do período de avaliação. Não habilitar se houver divergência.
5. Confirmar tratamento de cancelamento, reembolso parcial/integral, disputa, retenção e liberação no Asaas. Não reprocessar pagamentos existentes.
6. Período de avaliação: 10 subcontas, R$ 2.000 por subconta e 60 dias; controlar limites conservadoramente e bloquear novas operações quando não aptas. Não contornar bloqueio com repasse externo.
7. CI verde, revisão dos diffs, validação visual em ambiente de teste, revisão jurídica e operacional, aprovação da publicação de produção e aceite do titular. Nenhuma operação financeira real é parte desta PR.

Fontes: Playbook enviado pelo suporte Asaas; https://docs.asaas.com/docs/criacao-de-subcontas ; https://docs.asaas.com/docs/faq-periodo-de-avaliacao ; https://docs.asaas.com/docs/detalhamento-do-fluxo-de-aprova%C3%A7%C3%A3o-de-subcontas ; Resolução Conjunta 16/2025.
