---
description: Informações sobre dados, fornecedores, exportação, exclusão e direitos no piloto WorkEasy. Texto em revisão jurídica.
---

# Política de Privacidade

Este texto descreve o tratamento de dados no piloto WorkEasy e permanece em revisão jurídica. A identificação da operação aparece ao final desta página. O canal para dúvidas e pedidos sobre dados é o [SAC](/sac), pelo WhatsApp [11 99759-4545](https://wa.me/5511997594545).

## Quais dados são usados e para quê

- **Conta e acesso:** e-mail de acesso, nome, telefone e cidade quando informados, sessão e registros de acesso. Esses dados permitem autenticar, manter a sessão e identificar a conta.
- **Preferências e consentimentos:** finalidade, versão do texto, decisão e data, para registrar e aplicar suas escolhas.
- **Pedidos e atendimentos:** serviço, bairro, descrição, datas, urgência, propostas, valores, participantes, estados, observações e avaliações, para organizar o pedido e seu acompanhamento.
- **Cadastro profissional:** apresentação, ocupações, áreas atendidas e documentos exigidos pelo cadastro, quando enviados, para análise e apresentação do perfil.
- **Pagamentos, quando usados:** dados necessários à cobrança e ao recebimento, identificadores, valores, datas e estados. O número do cartão é informado na página do provedor de pagamento.
- **Recursos de cuidado, quando usados:** casa, pessoa cuidada, preferências, contato de emergência, plantões e relatórios. A localização na entrada e saída depende de consentimento e é registrada com precisão reduzida.
- **Atendimento e segurança:** relatos enviados ao SAC, denúncias, bloqueios, lista de espera e registros operacionais, conforme o recurso utilizado.

Campos livres e arquivos podem conter informações pessoais ou sensíveis. Não inclua dados de saúde, documentos ou informações de terceiros além do necessário. A existência de avisos e filtros não garante a remoção de todo conteúdo pessoal.

## Quem recebe informações

A hospedagem do site utiliza Cloudflare. A conta, o banco de dados, os arquivos e as funções do aplicativo utilizam Supabase. O envio dos e-mails de acesso utiliza Resend. Esses serviços participam do funcionamento dos recursos correspondentes.

Outras integrações dependem de ativação e uso: Asaas para pagamentos, Resend e WhatsApp Cloud API para notificações, Anthropic para assistentes de IA e Sentry para relato de erros. Abrir o WhatsApp de atendimento também leva você a um serviço externo.

Os assistentes de IA pedem uma escolha específica antes de enviar conteúdo. A recusa mantém disponível o uso manual do recurso. Não trate o texto enviado como anônimo: os filtros não eliminam necessariamente nomes, endereços ou todos os dados pessoais.

A visibilidade de perfis, pedidos e atendimentos depende do recurso e do vínculo da pessoa com ele. Administradores autorizados podem acessar os dados necessários à operação e ao atendimento. Você pode solicitar informações sobre os destinatários dos seus dados e as condições de armazenamento pelo SAC.

## Plantões em equipe

O acesso à escala depende de convite. Os integrantes veem os dados de identificação profissional, os horários e os recados da equipe. O gestor recebe candidaturas, solicitações de troca, registros de ponto e justificativas para organizar a escala, conferir horas e fechar valores. A agenda pessoal permanece privada. Evite colocar dados de saúde ou de pacientes em recados e anexos.

Você pode registrar o ponto por QR Code, pela localização autorizada ou por justificativa para avaliação do gestor. A leitura da câmera acontece no aparelho. No registro por GPS, o servidor compara as coordenadas com o local definido pela equipe. A marcação guarda o método e o horário, sem guardar suas coordenadas. O aplicativo não acompanha seu trajeto para fazer o registro de ponto.

O profissional responsável pelo plantão e o gestor podem consultar os comprovantes de ponto. Os avisos de cada equipe podem ser desligados na área de plantões. A exportação da conta inclui seus vínculos, candidaturas, turnos, marcações, solicitações, recados e avisos. Os anexos podem ser baixados no painel de ponto e ficam fora do arquivo de exportação.

## Mobilidade e localização

Na Central de Mobilidade, você pode escolher embarque e destino e abrir outro aplicativo. Confira os pontos antes de continuar. O pedido e o pagamento da viagem acontecem no serviço escolhido. O WorkEasy registra a escolha do aplicativo, sem contratar a viagem por você.

### Embarque, destino e mapa

Você pode começar a planejar a corrida antes de entrar na conta. Durante o login, o WorkEasy mantém o rascunho na memória da página por até 15 minutos para você retomar o preenchimento. Recarregar ou fechar a página pode apagar o rascunho.

Usar o GPS é opcional e depende da permissão do aparelho ou navegador. Você também pode digitar um endereço, informar coordenadas ou marcar um ponto no mapa. O GPS e o pino não iniciam uma busca externa de endereço.

Se você ativar o mapa, o aparelho pedirá ao OpenFreeMap (`tiles.openfreemap.org`) os dados necessários para exibir cada região. O serviço recebe seu endereço IP, a área exibida e o nível de zoom. Isso pode revelar sua localização, o embarque ou o destino, especialmente se você aproximar o mapa. O WorkEasy não inclui o texto digitado, os dados da conta ou a sessão nesses pedidos. O aparelho pode sugerir locais a partir dos dados já carregados. Você pode continuar sem ativar o mapa.

### Busca de endereços

Na entrada direta, a partir de três caracteres, o aparelho pode baixar do próprio WorkEasy um índice de ruas e pontos de referência da cidade de São Paulo. A hospedagem recebe o IP do aparelho. A busca nesse índice ocorre no aparelho, sem enviar o texto ou a posição. Funciona mesmo sem entrar na conta, usar o GPS ou abrir o mapa. As sugestões são aproximadas e podem indicar apenas um trecho da rua. Confira o ponto e o número do imóvel. Dados © [colaboradores do OpenStreetMap](https://www.openstreetmap.org/copyright).

Depois de entrar na conta, você pode solicitar uma busca externa pelo botão de busca ou pela tecla Enter. Quando essa busca está disponível, o WorkEasy envia o texto daquele campo pelo Supabase à [Geoapify](https://www.geoapify.com/) (`api.geoapify.com`). Versões anteriores usam o Photon (`photon.komoot.io`). Uma falha na Geoapify não transfere sua busca ao Photon.

Se você já escolheu o outro ponto da entrada direta, sua localização aproximada, arredondada a duas casas decimais, acompanha a busca externa para ordenar as sugestões. O serviço recebe o IP do servidor. O WorkEasy não encaminha seu identificador de conta, sessão ou IP. O texto e a localização podem identificar pessoas ou lugares. Evite incluir nomes, informações de saúde e outros detalhes desnecessários.

O Supabase verifica quais sugestões ficam em áreas atendidas. Se você escolher a rede própria do WorkEasy, o aplicativo pode consultar o catálogo interno enquanto você digita e enviar as coordenadas dos pontos ao Supabase para verificar a cobertura. Essa verificação não envia os pontos aos serviços externos de busca.

### Abertura de outro aplicativo

| Aplicativo e aparelho | Informações transmitidas pelo link |
|---|---|
| Uber | Coordenadas e nomes de embarque e destino, para preencher a viagem. |
| 99 quando o navegador é reconhecido como móvel | Tentativa de enviar coordenadas e nomes pelo link do aplicativo. Esse formato pode não funcionar na versão instalada. Navegadores em modo computador podem receber o site sem pontos. |
| 99 no computador ou pelo link alternativo para o site | Abertura do site sem os pontos da viagem. Você informa o trajeto no serviço. |
| inDrive | Abertura do site sem os pontos da viagem. Você informa o trajeto no serviço. |

O serviço externo pode receber dados de navegação do seu aparelho e aplicar sua política de privacidade. O WorkEasy não acrescenta ao link seu identificador de conta nem sua sessão de acesso. A validade e o preenchimento dos links dependem do aplicativo e do aparelho. Confira o destino e o preço antes de confirmar qualquer viagem.

### Registros e fornecedores

Na entrada direta, o registro interno contém conta, aplicativo, chave de repetição e data. Ele não copia os endereços ou coordenadas. Nos encaminhamentos ligados a um trajeto medido, também ficam a referência do trajeto, as áreas e a eventual faixa própria que estava na tela. Os registros entram na rotina de exclusão após 30 dias e são removidos com a exclusão da conta. A auditoria conserva separadamente o identificador da conta, o identificador do registro, a data e os metadados da ação, incluindo ambiente e aplicativo. Esse vínculo pode permanecer após os 30 dias e a exclusão da conta. O prazo automático de descarte dessa auditoria ainda está em definição.

Para limitar abuso da busca, o WorkEasy registra contagens por conta e minuto. A rotina de limpeza, programada a cada cinco minutos, remove contagens com mais de uma hora. Cada nova busca também limpa contagens da própria conta com mais de dez minutos. A eliminação depende da execução bem-sucedida dessas rotinas. A função de busca não grava o texto nem as respostas em tabelas. Logs técnicos e registros dos fornecedores têm regras próprias de conservação.

A região de processamento, os prazos e as condições de transferência internacional aplicáveis à Geoapify, ao Photon, ao OpenFreeMap e aos aplicativos externos continuam em verificação. Esta página descreve os dados enviados e as alternativas disponíveis. O [SAC](/sac) recebe pedidos de informação, acesso e exclusão relacionados ao WorkEasy e orienta sobre solicitações aos serviços externos.

## Sua sessão e suas escolhas

A sessão de acesso é mantida no navegador para permitir continuar conectado. Use a opção de sair, principalmente em dispositivo compartilhado. Em Minha conta, você pode revisar os consentimentos disponíveis e retirar escolhas opcionais.

O relato de erros só funciona quando configurado. Sua configuração remove dados de usuário, corpos de requisição e outros campos, sem gravação de sessão ou reprodução da navegação. Essa redução não representa garantia de anonimização de qualquer texto.

Para saber em que passo as pessoas desistem de pedir um serviço, chamar uma corrida, entrar, se cadastrar ou responder a um pedido, o app pode registrar o início e o fim de cada passo. Esse registro guarda só a jornada, o passo, o horário, se havia conta, qual versão da tela e o tipo de aparelho (site, site instalado, Android ou iPhone), com um código aleatório que vale para aquela visita. Não guarda nome, e-mail, conta, endereço, posição nem o que foi digitado. A medição fica desligada até ser ativada e os registros têm prazo de 90 dias.

Se você ligar os avisos neste aparelho, guardamos o endereço que o navegador cria para receber avisos, as chaves que protegem a mensagem e as datas de cadastro e de último uso. O aviso passa pelo serviço do seu navegador (Google, Apple, Mozilla ou Microsoft), que sabe que o aparelho recebeu algo e quando, mas não lê o texto, que segue cifrado. O texto diz só o assunto, sem nome, preço nem endereço. São até 5 aparelhos por conta. O registro é apagado quando você desliga os avisos em Minha conta, sai da conta, exclui a conta ou fica 60 dias sem abrir o site naquele aparelho. O recurso fica desligado até ser ativado e só funciona com a sua permissão no navegador.

## Cópia dos dados

Em Minha conta, você pode baixar uma cópia em JSON dos dados associados à sua conta. O arquivo informa quais conjuntos não puderam ser incluídos. Documentos enviados aparecem como referências de armazenamento; seus arquivos não são incorporados ao JSON. Para pedir ajuda ou dados ausentes da cópia, utilize o SAC.

## Exclusão e conservação

Você pode solicitar a exclusão em Minha conta. A exclusão pelo app fica indisponível enquanto houver atendimento pago, em andamento ou em contestação. Entre em contato com o SAC para tratar a pendência ou fazer um pedido específico sobre seus dados.

Quando a exclusão é concluída, o acesso à conta e os documentos enviados são removidos. Dados de cadastro e determinados textos pessoais são apagados ou substituídos. Nas casas sob sua responsabilidade na linha de cuidado, os dados das pessoas cuidadas e os registros vinculados à casa também são removidos.

Parte dos pagamentos, atendimentos, itens e totais de orçamentos, auditoria e provas de consentimento permanece. Excluir a conta não significa eliminar todos os registros nem os cadastros mantidos pelos fornecedores externos.

Os registros de acesso do próprio app têm prazo de 6 meses. Os registros de uso dos assistentes de IA têm prazo de 1 dia. As provas de consentimento têm prazo de 5 anos contado da exclusão, com identificação indireta e vínculo restrito. Esses prazos descrevem as regras de conservação implementadas; não são um prazo único para todos os dados.

Os demais prazos de conservação e o tratamento dos registros mantidos pelos fornecedores continuam em revisão. Você pode pedir informações sobre o que permaneceu, por quanto tempo e por qual motivo. Veja também [como excluir a conta](/excluir-conta).

## Seus direitos e atendimento

Entre outros direitos, você pode solicitar confirmação e acesso, correção, informações sobre compartilhamento, portabilidade nos termos aplicáveis, revogação do consentimento e anonimização, bloqueio ou eliminação nas hipóteses da LGPD. A eliminação tem exceções legais. O exercício desses direitos é gratuito.

Envie o pedido pelo SAC, dizendo o que precisa. A confirmação da identidade ou da representação pode ser necessária para proteger os dados. As restrições da exclusão automática não impedem apresentar seu pedido ao atendimento.

Consulte também as [orientações da ANPD sobre direitos dos titulares](https://www.gov.br/anpd/pt-br/assuntos/titular-de-dados/direito-dos-titulares) e a [LGPD, especialmente os artigos 16 e 18](https://www2.camara.leg.br/legin/fed/lei/2018/lei-13709-14-agosto-2018-787077-normaatualizada-pl.html).
