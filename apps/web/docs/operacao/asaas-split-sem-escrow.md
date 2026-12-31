# Homologação de pagamentos automáticos sem Escrow

Protocolo Asaas 2281028. Integração isolada para Sandbox. A compatibilidade comercial, o prazo e o cancelamento da reserva dependem de resposta por escrito. Não publicar como opção de pagamento.

Execute a simulação sem rede com Node 22.20 ou 24 na pasta apps/web.

    node --experimental-transform-types scripts/verify-automatic-split.mjs

O servidor de ensaio chama followSandboxBooking após o aceite autenticado do cliente. Forneça ao adaptador uma chave de teste da subconta emissora aprovada, o cliente dessa mesma subconta, um token dessa pessoa e o IP do dispositivo. Nunca receba PAN ou CVV. Use openJournal em arquivo privado persistente, compartilhado por todas as tentativas da mesma instância. O leitor load deve buscar o pedido no servidor e verificar a identidade, a exclusividade da cobrança, a ausência de disputa e de Escrow e a confirmação do cliente. Não passe valores vindos de um formulário diretamente para o leitor. expiresAt é o limite local em milissegundos, conservador e dentro do prazo do emissor.

O cartão reserva o valor e o monitor aguarda confirmação do cliente. Apenas a captura integral é solicitada. Pix devolve o QR para pagamento pelo cliente. Para conciliar, repita sandboxEvent sem token com a mesma referência e o mesmo diário. Confirmação da cobrança não comprova liquidação do split. Em caso de criação ou captura inconclusiva, confira a referência externa no Asaas antes de qualquer intervenção. Não apague o diário para tentar de novo. Cancelamentos e disputas bloqueiam a captura e exigem revisão da reserva.

Exemplo em centavos com tarifa simulada de 500. Para preço de 20000 e comissão contratada de 2000, a subconta retém 18000 e o split fixo da plataforma é 1500. Se a simulação não cobrir o repasse, nenhuma cobrança é criada.

Antes da produção, validar com credenciais de teste o retorno da divisão, o prazo e a reversão. Conectar tokenização e consentimento, transições de serviço com reserva, exclusão mútua com payments-create, conciliação por webhook, cancelamento e reembolso ao livro de pagamentos transacional. O diário local não substitui o banco da produção. O checkout vigente continua inalterado.
