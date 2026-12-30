# Kit da Fase 1: primeiras 8 diaristas (O36)

Documento O36 · 26/12/2026 · fase de 28/12/2026 a 17/01/2027. Textos prontos para copiar. Completa o [kit de campo O28](28-kit-de-campo.md), que continua valendo para cartão, cadastro assistido e regras de contato.

> **Rascunho. Não é parecer jurídico.** Troque o que está entre colchetes antes de usar. Nada daqui foi enviado ou publicado.

**Portão da fase.** 8 diaristas aprovadas, de qualquer lugar da região (DD246), 15 conversas de nicho.

**Ordem.** Primeiro quem trabalha, depois quem contrata. Enquanto não houver as 8 aprovadas, não divulgue para clientes: o pedido terminaria em "Ainda não temos ninguém".

## 1. Antes da primeira saída (30 min)

1. Entre no site com um e-mail que nunca usou e confirme que o código chega.
2. Mande um "oi" de outro celular para o WhatsApp da operação e responda por ele.
3. O rodapé do site mostra o WhatsApp do SAC, mas não um e-mail (visto em 26/12/2026). Confirme que esse número é só do WorkEasy e defina o e-mail.
4. Confira que a DD246 já foi publicada. Em Administração > Configurações, a lista "Bairros do piloto" deve estar vazia: assim o serviço vale em toda a região. Não marque a célula de lançamento.

5. No painel do Supabase, em Authentication > Rate Limits, confira o limite de e-mails por hora: **30**. Ele vale para o site inteiro. Em 30/12/2026, com o limite anterior, o servidor parou de enviar códigos depois de 3 em 17 minutos e recusou os 6 pedidos seguintes de uma pessoa que estava no cadastro. O dono mudou a configuração no mesmo dia, e um código novo saiu e foi aceito uma hora depois. Um envio só não prova o número salvo: confira no painel.

Se 1, 2 ou 5 falhar, adie a saída: a pessoa não conseguiria terminar o cadastro.

## 2. Analisar o cadastro de uma diarista ou passadeira (10 a 15 min)

1. Abra Administração > Prestadores. A fila vem por prazo; toque no cadastro.
2. Em cada documento, toque em "Ver arquivo".
3. **Documento com selfie:** o rosto é o mesmo, o nome bate com a conta, a foto está legível e a pessoa tem 18 anos ou mais.
4. **Cadastro fiscal:** CPF ou MEI com o mesmo nome e situação regular.
5. **Antecedentes:** o nome bate. Confira a autenticidade no site do órgão que emitiu.
6. Está certo: "Aceitar". Falta algo: "Devolver", com o motivo pronto. A pessoa corrige só aquele item.
7. Em "Confirmar registro", escreva como e quando conferiu.
8. Toque em "Aprovar cadastro" e libere só a ocupação conferida.
9. Se a certidão trouxer anotação, não decida sozinho: não aprove nem recuse: deixe em espera ([O37](37-operar-sem-advogado.md), seção 2).
10. Avise a pessoa pelo canal que ela escolheu.

## 3. Taxa: o texto que a diarista ouve

```text
O cadastro é de graça e não tem mensalidade.
Os primeiros 20 serviços do WorkEasy, somando todas as profissionais, são sem taxa. O cliente paga direto a você.
Depois, a taxa é de 10% de cada serviço concluído que veio pelo WorkEasy. Exemplo: serviço de R$ 200, taxa de R$ 20.
Avisamos antes de começar a cobrar. Quem define o preço é você.
Não prometemos quantidade de pedidos.
```

Três diferenças em relação ao texto do plano. "Pago pelo app" virou "concluído que veio pelo WorkEasy", que vale para a taxa quinzenal escolhida na DD244 ([O37](37-operar-sem-advogado.md), seção 3). "20 serviços" virou "somando todas as profissionais", para ninguém entender 20 por pessoa. "Cuida do Pix" saiu, porque na Fase 2 o pagamento é direto.

**Se ela perguntar "por que 10%?"** "É o que paga o site, a conferência de quem entra e o atendimento. Se você não fizer serviço pelo app, não paga nada."

**Se ela perguntar "como eu pago?"** "O cliente paga direto a você, o valor inteiro. A cada 15 dias eu mando a lista dos serviços concluídos e você paga 10% por Pix. Num serviço de R$ 200, são R$ 20. Se algo estiver errado na lista, você me diz antes de pagar." (DD244)

## 4. Porteiro ou zelador (2 min por prédio)

```text
Bom dia! Meu nome é [NOME], sou do WorkEasy, um site de diaristas aqui do bairro.
Estou cadastrando diaristas e passadeiras que já trabalham por aqui. É de graça para elas.
Você conhece alguém que limpa bem aqui no prédio? Pode entregar este cartão a ela?
Se ela quiser, ela mesma me chama. Não preciso do nome nem do telefone dela.
```

Depois, para o mural:

```text
Quem autoriza cartaz no mural: o síndico ou a administradora? Como falo com eles?
```

Pedido ao síndico, a ser respondido por escrito:

```text
Olá! Sou [NOME], do WorkEasy, site que reúne diaristas e passadeiras de São Paulo e região.
Posso deixar um cartaz A5 no mural do prédio por 30 dias? Ele convida profissionais a se cadastrar.
Não peço lista nem contato de moradores. Se quiser que eu retire antes, é só avisar.
Se concordar, responda "autorizo", com o nome do prédio.
```

O plano sugeria perguntar o nome de quem limpa. O kit não faz isso: a regra é não coletar contato de terceiros. Não ofereça dinheiro ou brinde ao porteiro.

## 5. Post para grupos (uma vez por grupo, com permissão)

Ao administrador:

```text
Oi! Sou [NOME], do WorkEasy. Posso publicar uma vez no grupo um convite para diaristas e passadeiras do bairro? O texto está abaixo. Se não puder, sem problema.
```

O post:

```text
Você é diarista ou passadeira em São Paulo ou região?

O WorkEasy está cadastrando as primeiras profissionais.
• Cadastro grátis, sem mensalidade
• Você define preço e dias, e escolhe quais pedidos responder
• Os primeiros 20 serviços do site, somando todas as profissionais, são sem taxa; depois, 10% de cada serviço concluído que veio pelo WorkEasy

Não é vaga de emprego e não garantimos quantidade de pedidos. Pedimos documento e antecedentes, só pelo site.

Cadastro: https://workeasy.ia.br/para-profissionais?origem=grupo-bairro
Dúvidas: [WHATSAPP DA OPERAÇÃO]

Publicado com autorização do administrador.
```

Não chame no privado quem só reagiu.

## 6. Ficha de triagem (5 min, com quem procurou você)

Diga antes: "Vou anotar as respostas só para o seu cadastro. Pode pular o que não quiser." Não anote doença, religião, gravidez, filhos nem dados de clientes dela.

| # | Pergunta | Segue se |
|---|---|---|
| 1 | Você faz faxina, passa roupa ou os dois? Há quanto tempo? | Faz pelo menos um |
| 2 | Em que bairro ou cidade você está? Até onde vai? | São Paulo ou região metropolitana |
| 3 | Quais dias estão livres nas próximas 2 semanas? | Pelo menos 1 dia |
| 4 | Quanto cobra por dia ou por hora? Inclui produto e transporte? | Sabe dizer o preço |
| 5 | Tem 18 anos ou mais? | Sim |
| 6 | Trabalha com CPF ou MEI? | Qualquer um |
| 7 | Tem em mãos documento com foto? Já tirou a certidão de antecedentes? | Tem, ou quer ajuda para tirar |
| 8 | Usa o celular sozinha ou prefere ajuda no cadastro? | Qualquer resposta |
| 9 | Se a taxa de 10% começar depois dos 20 primeiros serviços, continua? | Anote sim, não ou talvez |
| 10 | Tem cliente que atende mais de 2 dias por semana? | Explique a trava: até 2 dias na mesma casa |
| 11 | Como prefere que a gente avise você? | Anote o canal |

**Resultado:** pronta (1 a 7 certas), falta documento, ou fora da região ou da ocupação (lista de espera). Marque o canal: POR, IND, COM, GRU.

A pergunta 9 já mede o portão da Fase 2 (5 aceitando a taxa), mas é intenção. Vale o que ela fizer depois.

## 7. Vinte prédios para visitar

Fonte: páginas públicas de imobiliárias, vistas em 26/12/2026. **Confirme no local** o endereço, a portaria e quem autoriza. O distrito é o que o anúncio informa. A lista não traz nome de síndico nem de morador.

| # | Prédio | Endereço | Fonte |
|---|---|---|---|
| | **Vila Mariana** | | |
| 1 | Residencial Vicino | R. Domingos de Morais, 1018 | [Loft](https://loft.com.br/condominio/residencial-vicino-vila-mariana-sao-paulo-sp/1vd3wbi) |
| 2 | Conjunto do Paraíso (misto) | R. Domingos de Morais, 770 | [Zap](https://www.zapimoveis.com.br/condominio/sp-sao-paulo-vila-mariana-conjunto-comercial-e-residencial-do-paraiso-id-ad6333d7-0a3c/) |
| 3 | Residencial Mofarrej | Av. Lins de Vasconcelos, 3111 | [QuintoAndar](https://www.quintoandar.com.br/condominio/residencial-mofarrej-vila-mariana-sao-paulo-9jpqms86d7) |
| 4 | Saint Paul Residence | Av. Lins de Vasconcelos, 2999 | [QuintoAndar](https://www.quintoandar.com.br/condominio/saint-paul-residence-vila-mariana-sao-paulo-ek99sgmq7k) |
| 5 | VM 303 | R. Dr. Neto de Araújo, 303 | [QuintoAndar](https://www.quintoandar.com.br/condominio/vm-303-vila-mariana-sao-paulo-9pm8smw99k) |
| 6 | Absolute | R. Paula Ney, 673 | [QuintoAndar](https://www.quintoandar.com.br/condominio/absolute-vila-mariana-sao-paulo-jdjrs901qk) |
| 7 | Ed. Ana Hila Liguori | R. Topázio, 237 | [Lopes](https://www.lopes.com.br/condominios/sp/sao-paulo/vila-mariana/REC24656/cond-edificio-ana-hila-liguori-r-topazio-237) |
| | **Saúde** | | |
| 8 | Praia de Torres | R. Ibituruna, 91 | [Loft](https://loft.com.br/condominio/edificio-praia-de-torres-saude-sao-paulo-sp/gng25h) |
| 9 | Day Flowers | R. Ibituruna, 132 | [Lopes](https://www.lopes.com.br/condominios/sp/sao-paulo/saude/REC236490/condominio-edificio-day-flowers-rua-ibituruna-132) |
| 10 | Today Saúde | R. Ibituruna, 278 | [QuintoAndar](https://quintoandar.com.br/condominio/today-saude-residencial-parque-imperial-sao-paulo-keys5y9yvp) |
| 11 | Tivoli III | R. General Chagas Santos, 371 | [Lopes](https://www.lopes.com.br/condominios/sp/sao-paulo/saude/REC215486/condominio-edificio-tivoli-iii-rua-general-chagas-santos-371) |
| 12 | Portinari Saúde | R. Dr. Nogueira Martins, 393 | [QuintoAndar](https://www.quintoandar.com.br/condominio/portinari-saude-vila-da-saude-sao-paulo-3keys4627p) |
| 13 | Reserva da Saúde | R. Apotribu, 228 | [QuintoAndar](https://www.quintoandar.com.br/condominio/reserva-da-saude-vila-da-saude-sao-paulo-9d37s7qvop) |
| | **Moema** | | |
| 14 | Elevo Moema | R. Pintassilgo, 224 | [QuintoAndar](https://www.quintoandar.com.br/condominio/elevo-moema-moema-sao-paulo-2drrs3jowd) |
| 15 | Most Moema Home | R. Pintassilgo, 575 | [QuintoAndar](https://www.quintoandar.com.br/condominio/most-moema-home-moema-sao-paulo-drrsrrrryd) |
| 16 | BEM Moema | Av. Bem-te-vi, 223 | [QuintoAndar](https://www.quintoandar.com.br/condominio/bem-moema-moema-sao-paulo-dzqsng9o3d) |
| 17 | Edifício da R. Tuim | R. Tuim, 613 | [QuintoAndar](https://www.quintoandar.com.br/condominio/rua-tuim-613-moema-sao-paulo-xplgsoq40k) |
| 18 | Porto Fino | Al. dos Jurupis, 350 | [QuintoAndar](https://www.quintoandar.com.br/condominio/porto-fino-moema-sao-paulo-9dzqsmjmdz) |
| 19 | Portezuelo | Al. dos Aicás, 1176 | [QuintoAndar](https://www.quintoandar.com.br/condominio/portezuelo-moema-sao-paulo-0d71s0xjdj) |
| 20 | Edifício da R. Diogo Jácome | R. Diogo Jácome, 535 | [QuintoAndar](https://www.quintoandar.com.br/condominio/rua-diogo-jacome-535-moema-sao-paulo-k99s1wnmzk) |

**Duas saídas de 2 horas.** Saída 1: números 8 a 12, depois 1 e 2. Saída 2: 14 a 18. O resto fica para substituir recusas. Meta: 5 prédios com autorização por escrito.

## 8. Dez canais do bairro

**Não encontrei grupo aberto de Facebook ou WhatsApp que eu pudesse confirmar.** A busca pública não mostra. Abaixo estão 5 canais localizados, que podem publicar ou indicar o administrador, e 5 buscas para fazer logado. Os 5 últimos ainda não são grupos confirmados.

| # | Canal | Como falar | Situação |
|---|---|---|---|
| 1 | Associação de Moradores da Vila Mariana (AVM) | [Instagram](https://www.instagram.com/associacaovilamariana/), [Facebook](https://www.facebook.com/avmvilamariana/) | Página localizada; atividade não conferida |
| 2 | Vila Mariana, Bairro de São Paulo | [Facebook](https://www.facebook.com/VilaMarianaSP/) | Página localizada; atividade não conferida |
| 3 | Moema e Região (notícias e eventos) | moemaeregiao.com.br | Localizado em resultado de busca |
| 4 | Guia do bairro de Mirandópolis (Saúde) | [bairromirandopolis.com.br](https://bairromirandopolis.com.br/) | Localizado em resultado de busca |
| 5 | Associação de Moradores de Moema | Citada na [agenda da Subprefeitura](https://prefeitura.sp.gov.br/web/vila_mariana/w/acesso_a_informacao/agenda/71042) | Existe; contato não encontrado |
| 6 | Buscar no Facebook: "Moradores da Vila Mariana" | Ler as regras e pedir ao administrador | A confirmar |
| 7 | Buscar: "Moradores de Moema" | Idem | A confirmar |
| 8 | Buscar: "Bosque da Saúde" e "Praça da Árvore" | Idem | A confirmar |
| 9 | Buscar: "Vila Clementino moradores" | Idem | A confirmar |
| 10 | Buscar: "Diaristas São Paulo zona sul" | Idem; é onde está a oferta | A confirmar |

As buscas levam uns 20 minutos. Anote nome, regra sobre divulgação e data da permissão.

## 9. Perfil da Empresa no Google

**Confira antes de criar.** O Google restringe perfis de intermediários e de quem não atende o cliente pessoalmente. As regras oficiais não abriram nesta sessão, então a aprovação do WorkEasy é incerta. Leia [as diretrizes](https://support.google.com/business/answer/3038177?hl=pt-BR). Se não couber, não force: um perfil suspenso custa mais do que não ter um.

| Campo | Texto |
|---|---|
| Nome | WorkEasy |
| Categoria | Serviço de limpeza residencial, só se as diretrizes aceitarem intermediário |
| Endereço | Não mostrar |
| Área | São Paulo e região metropolitana |
| Site | https://workeasy.ia.br |
| Telefone | [WHATSAPP DA OPERAÇÃO], nunca o da clínica |
| Horário | [DIAS ÚTEIS E HORÁRIO EM QUE VOCÊ RESPONDE] |

Descrição:

```text
O WorkEasy conecta moradores de São Paulo e região a diaristas e passadeiras autônomas. Você diz o serviço, onde é e o dia, e a profissional responde com o preço dela. Conferimos documento e antecedentes no cadastro. O WorkEasy intermedeia o contato; o serviço é feito por profissionais autônomas. É diarista ou passadeira? O cadastro é gratuito.
```

Primeira publicação:

```text
Estamos cadastrando diaristas e passadeiras de São Paulo e região. Cadastro gratuito, você define preço e dias. Não é vaga de emprego.
```

Pedido de avaliação, só depois de um serviço concluído e igual para todos, sem brinde:

```text
Obrigado por usar o WorkEasy. Se puder, conte no Google como foi, bom ou ruim: [LINK]
```

## 10. Cartazes com QR

**Antes de imprimir.** A empresa no rodapé do site é a clínica. O cartaz precisa identificar a empresa responsável, e isso junta as duas marcas. A atividade cabe nesse CNPJ, segundo resposta que o dono recebeu e informou em 30/12/2026: pode imprimir. Os dois endereços dos QR abriram no site publicado em 26/12/2026.

**Cartaz A, para profissionais (usar já).** QR: `https://workeasy.ia.br/para-profissionais?origem=portaria`

```text
DIARISTA OU PASSADEIRA?
Receba pedidos de São Paulo e região.
Cadastro grátis. Você define preço e dias.
Aponte a câmera e comece.

Não é vaga de emprego. Não garantimos quantidade de pedidos.
Os primeiros 20 serviços do site, somando todas as profissionais, são sem taxa. Depois, 10% de cada serviço concluído que veio pelo WorkEasy.
[RAZÃO SOCIAL] · CNPJ [CNPJ] · [E-MAIL DO SAC]
```

**Cartaz B, para moradores (só depois das 8 aprovadas).** QR: `https://workeasy.ia.br/pedido?servico=diarista`

```text
PRECISA DE DIARISTA OU PASSADEIRA?
Peça pelo celular, em São Paulo e região metropolitana.
Documento e antecedentes conferidos no cadastro.
Você vê o preço antes de combinar.

Profissionais autônomas. Prazo e disponibilidade dependem da agenda delas.
[RAZÃO SOCIAL] · CNPJ [CNPJ] · [E-MAIL DO SAC]
```

Imprima um e teste o QR com dois celulares antes de imprimir os outros.

## 11. Quinze conversas de nicho (10 min cada)

Cinco por nicho, até 17/01/2027. Só com quem você já conhece fora da clínica, quem foi indicado e aceitou falar, ou quem atende no local. **Nunca pacientes nem contatos da clínica.**

Abertura:

```text
Estou estudando como [anfitriões / escritórios / quem está de mudança] resolvem a limpeza. Não vou vender nada hoje. Posso fazer três perguntas, em 10 minutos?
```

As três perguntas, iguais para todos:

1. Quanto você paga hoje por limpeza? O que está incluído?
2. Quantas limpezas faz por mês?
3. O que acontece quando a pessoa falta? Quando foi a última vez?

| Nicho | Pergunta extra | Cuidado |
|---|---|---|
| Anfitrião de temporada | Quanto tempo tem entre a saída e a entrada do hóspede? | Prazo curto; não prometa |
| Escritório ou consultório | Precisa de nota fiscal? Quem aprova o gasto? | Exige MEI e nota; pergunte ao contador |
| Mudança | Quem escolheu a limpeza: você, a imobiliária ou o proprietário? | Serviço único; pouca recompra |

Fecho, com a mesma frase para todos:

```text
Se eu tiver uma profissional conferida, pelo preço que você paga hoje, você testaria uma limpeza até [DATA]?
```

Conta como **aceite** só "sim" com data e endereço do bairro. "Me avisa" é não. Quem aceitar espera até haver profissional aprovada.

| Data | Nicho | Paga por limpeza | Por mês | Última falta | Teste com data? |
|---|---|---|---|---|---|
| | | | | | |

**Decisão.** O nicho com 2 aceites em 5 vira a segunda frente. Dois nichos empatados: fica o de maior valor por mês (preço × limpezas). Nenhum: não abra segunda frente. Cinco conversas mostram direção, não provam mercado.
