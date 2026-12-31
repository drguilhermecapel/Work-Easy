# Plantões, catálogo e comissão por serviço

## Contratação e descoberta

O catálogo mantém os endereços das áreas e dos serviços. As dez categorias e os grupos de serviços servem à navegação. O pedido sempre identifica uma ocupação específica. Por exemplo, o laudo de ar-condicionado continua com seus próprios requisitos de habilitação mesmo quando a busca também apresenta manutenção.

A área profissional não tem mensalidade nem cota mensal de propostas. Permanece o limite de respostas por pedido. O endereço antigo de assinatura leva a [Recebimentos e comissões](/pro/recebimentos), onde o profissional encontra o cadastro de recebimento e os termos de cada ocupação.

## Montar uma escala

1. Entre em **Plantões** e abra a gestão em `/plantoes/gestao`. Crie uma equipe com unidade, setor, descanso mínimo e limite semanal. Para ponto por localização, cadastre a posição da unidade e o raio de validação.
2. Gere um convite por integrante e compartilhe o código em privado. Cada código vale por sete dias e pode ser usado uma vez. O profissional entra em `/plantoes` e precisa estar aprovado em uma ocupação que aceita a unidade de preço por plantão. Quando você remove alguém da equipe, os convites daquela equipe que ainda não foram usados deixam de valer: gere outro para quem ainda vai entrar. Quando a pessoa sai por conta própria, os convites continuam valendo.
3. Abra vagas, escolha o serviço exigido, datas, valor por turno e recorrência. As datas são exibidas no horário de Brasília. Um lote pode gerar até 52 vagas. Para um contrato externo que só será organizado na agenda, escolha a escala interna.
4. Escolha um candidato habilitado. O profissional confirma o plantão e o horário fica reservado na agenda. Para uma alteração, ele pode pedir cobertura à equipe, passar para uma pessoa ou trocar dois turnos. O responsável original permanece até o aceite do colega e a aprovação do gestor.
5. Na entrada e na saída, o profissional marca o ponto. O QR do gestor vale por um minuto. O GPS depende do consentimento da pessoa e da configuração da unidade. Há também a opção de informar o horário e apresentar justificativa. O gestor confere as marcações, pede correção ou valida os horários. A marcação devolvida para correção sai do plantão, mas fica no registro de auditoria: se era entrada ou saída, o horário e o jeito de marcar. A aprovação do profissional é conferida na entrada; quem já entrou registra a saída mesmo se perder a aprovação durante o plantão. Uma ausência não é um plantão realizado.
6. Confira o relatório e feche o plantão. O preço é o valor combinado por turno. As horas previstas e trabalhadas são apuradas separadamente. O fechamento de um plantão intermediado gera um único atendimento para pagamento. O fechamento da escala interna não cria cobrança. A área de Cuidado domiciliar mantém suas permissões próprias.

Quando quem gerencia exclui a conta, as equipes e as escalas dele são apagadas junto. Cada profissional com plantão pela frente ou em andamento nessas equipes recebe um aviso por plantão: "Um plantão com você foi cancelado porque a conta da outra parte foi excluída."

## Repasse e operação

O Work Easy aplica 10% sobre o preço de cada contratação intermediada elegível, inclusive recorrências, sem teto. Num serviço de R$ 100, o profissional recebe R$ 90, o Work Easy fica com R$ 10 brutos e absorve as tarifas do processamento. O cálculo descarta a fração de centavo da comissão por serviço. Devoluções recalculam a comissão sobre a base restante. Conferir divergências de repasse na administração.

A publicação não ativa dinheiro. Verificar a política da ocupação, a liberação específica vigente, a versão aceita pelo profissional, as duas configurações do servidor (`commission_enabled` e `service_recurring_commission_enabled`), a conta e carteira do Asaas e a conciliação dos webhooks. A classificação antiga do catálogo, isoladamente, não autoriza cobrança. Na ausência de liberação ou aceite, a comissão é zero. Não há cobrança retroativa. A linha de Cuidado e o transporte conservam controles próprios.

## Verificação e publicação

- Rodar o Web CI, incluindo pgTAP, a disputa concorrente por convite e substituição, as funções e a comparação dos tipos gerados.
- Após integrar na main, conferir as migrações pendentes no ensaio de Publicar Supabase. Publicar banco, catálogo e funções da mesma revisão. Em seguida publicar a PWA pelo workflow de Cloudflare Pages.
- Conferir o identificador de revisão em `/.well-known/workeasy-release.json`, categorias, links dos serviços, acesso a plantões, termos e privacidade. Exercitar ponto e valores somente com contas de ensaio em ambiente isolado.
- Se houver divergência financeira, desligar a cobrança recorrente e reconciliar os atendimentos afetados antes de voltar a cobrar. Seguir o [procedimento de recuperação](23-recuperacao-20261213.md) para a PWA e as funções. Manter os registros e as migrações aplicadas.
