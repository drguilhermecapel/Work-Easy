Dossiê de pesquisa. Não é parecer jurídico, contábil, tributário nem de propriedade intelectual; serve de base para a conversa com o profissional competente.

Rascunho para revisão de advogado. Não é parecer jurídico.

# Dossiê F10 (fase 4): critérios e candidatas para expansão para outras cidades

**Pesquisa inicial em 08/11/2026.** O estudo cobre critérios de entrada, cinco candidatas fora de São Paulo, riscos por cidade e as condições de expansão. A atualização documental de 03/12/2026 cobre transporte de passageiros por aplicativo, ISS, Pix, acesso domiciliar à internet, estabelecimentos formais e perfil demográfico. A pesquisa é de mesa e não mediu liquidez nas cidades candidatas.

## Resumo

- **Candidatas:** Rio de Janeiro (6.731.133 habitantes), Brasília (3.009.996), Fortaleza (2.582.360), Salvador (2.559.945) e Belo Horizonte (2.415.451). A população é estimada pelo IBGE para 2026. A população urbana, a renda domiciliar média e mediana e o PIB per capita constam no [perfil das candidatas](#parte-b-candidatas).
- **ISS:** as normas das cinco candidatas e de São Paulo trazem alíquotas de referência para as rubricas pesquisadas. O código de serviço, a base e o local da incidência para cada fluxo do WorkEasy dependem da validação fiscal. [Comparação das normas](#iss-para-intermediação-e-transporte)
- **Transporte por aplicativo:** a atualização de 03/12 localizou referências oficiais nas cinco praças. O DF prevê certificado anual, BH mantém o processo de credenciamento da plataforma, Salvador prevê autorização da operadora e Fortaleza documenta credenciamento e vistoria. No Rio, o TJRJ declarou inconstitucionais partes do decreto de 2021. [Atualização de mobilidade](#transporte-por-aplicativo-em-03122026)
- **Viabilidade do endereço:** a atualização de 04/12 identifica o procedimento oficial nas cinco praças candidatas. A análise depende da atividade e do endereço escolhidos. [Viabilidade locacional e licenciamento](#viabilidade-locacional-e-licenciamento)
- **Pix:** o BCB registrou de 75,5 a 235,6 milhões de operações de pagadores pessoa física nas cinco candidatas em outubro de 2026. A comparação com o mesmo mês de 2025 está no [recorte municipal](#uso-de-pix-nas-praças-candidatas).
- **Conectividade:** no Censo 2022, entre 91,27% e 96,20% dos moradores das cinco candidatas viviam em domicílios com internet. [Recorte municipal](#conectividade-domiciliar-nas-praças-candidatas)
- **Atividade formal:** o CEMPRE 2024 fornece contagens comparáveis de unidades locais em cinco classes CNAE nas candidatas. [Recorte de estabelecimentos](#estabelecimentos-formais-por-atividade)
- **Concorrência:** as buscas citaram plataformas nacionais (GetNinjas, Parafuzo, Cronoshare, Maria Brasileira, Clickasa) em quatro das cinco cidades, e classificados (OLX, Cronoshare) em quatro; em vários casos a cobertura local não foi confirmada. Em Fortaleza só apareceu o GetNinjas; em Belo Horizonte, operadores locais (Engehall, S.O.S do Lar) e OLX. Apps locais confirmados foram poucos. Ausência nas buscas não prova ausência de concorrente.
- **Regra do plano (revista em 21/12/2026, plano LO-06):** a regra numérica de cidade e de país está no O08, adendo "os 4 níveis de portão": outra cidade só abre com 3 distritos verdes por 8 semanas, 200 serviços pagos (100 nos últimos 30 dias), recompra de 30%, disputas abaixo de 5%, comissão ligada e conferida, 80% dos pagos sem toque, segunda pessoa operando e, na cidade nova, responsável local e 10 aprovados por ocupação. Fora de São Paulo, só serviços. [Parte (d)](#parte-d-regra-do-plano)
- **Recomendação:** não expandir agora. Levantar os dados que faltam (oferta disponível, painel NFS-e e conectividade móvel nos recortes do piloto) e revisar a ordem depois que o piloto de São Paulo tiver liquidez medida. A ordem preliminar da parte (c) é provisória.

## Método e limites da pesquisa inicial

**Abri e li (08/11/2026):**
- IBGE, SIDRA (API), tabela 6579 (estimativas de população), para as cinco candidatas e três reservas. Li a resposta por leitura de página, não o JSON completo. O ano de referência indicado pela tabela é 2026.
- IBGE, SIDRA (API), tabela 5938 (PIB dos municípios), variável "Produto Interno Bruto a preços correntes", ano 2023, em mil reais. O valor do Rio saiu igual em duas leituras; as demais cidades saíram em uma.
- Câmara dos Deputados, texto da LC 116/2003 (publicação original, DOU de 1º/8/2003): art. 3º, caput, e art. 8º, inciso II. Esta versão não traz art. 8º-A.
- Câmara dos Deputados, texto da Lei 13.640/2018 (DOU de 27/3/2018): inciso X do art. 4º da Lei 12.587/2012 (incluído pela lei) e art. 11-A, caput.
- Agência Câmara, notícia de 06/01/2026 sobre a transição da reforma tributária (cronograma de CBS, IBS, ICMS e ISS).
- Cetic.br, nota de imprensa de 31/10/2024 sobre a TIC Domicílios 2024 (conectividade urbana e rural; Pix).
- BCB, Portal de Dados Abertos, conjunto "Estatísticas do Pix" (lista de recursos e licença ODbL). Não li os dados em si.
- Blog de contabilidade (fonte secundária), tabela de ISS das capitais, atualizada em 01/07/2026. Serve só de pista: não traz alíquota padrão por capital.

**Não consegui abrir (falha de acesso):**
- IBGE Cidades, painel de Rio de Janeiro (cidades.ibge.gov.br): HTTP 403. Por isso o PIB per capita ficou [incerto].
- SIDRA, metadado da tabela 5938 (apisidra.ibge.gov.br/desc/t/5938): HTTP 403. Sem ele não localizei a variável de PIB per capita.
- SIDRA, tabela 9510 (CEMPRE por divisão da CNAE 2.0): HTTP 400. Por isso não há contagem de prestadores por categoria.
- Seade (seade.gov.br): HTTP 503. O Seade é a fonte estadual de São Paulo; não é necessário para as candidatas fora do estado.
- IBGE Agência (nota de rendimento domiciliar per capita 2022): HTTP 403. Números que apareceram em trecho de busca não foram usados.
- Anatel, "Densidades.pdf" (metadados do conjunto de densidade): o PDF veio comprimido e não foi lido.
- Prefeitura de Salvador, caderno de perguntas e respostas (PDF de março de 2026): não tentei abrir nesta sessão. Só o trecho de busca cita alíquota de 3%.
**Só trechos de resultado de busca (não abri as páginas):** lojas e sites de concorrentes (GetNinjas, Parafuzo, Cronoshare, Engehall, Maria Brasileira, Clickasa, OLX), notícia de preço de diarista em BH, portal da NFS-e (o painel municipal guarda a alíquota de cada município; não há tabela nacional consolidada) e notas sobre a LC 214/2025 e a Lei 13.640. Uso esses trechos só como pista e indico cada um como tal.

**Não li nem pesquisei:**
- texto da LC 214/2025 (só a notícia da Câmara);
- Planalto (não tentei nesta sessão; usei a versão da Câmara);
- ISS de cada município, leis e decretos municipais, código de posturas de cada cidade, regras municipais de transporte por aplicativo;
- Censo 2022 por município (renda domiciliar, população urbana, densidade);
- número de prestadores por categoria em cada cidade;
- regras do Distrito Federal;
- jurisprudência.
- O08: no repositório, o O08 é citado como `operacao/kpis.sql` (O01, linha 334, no D22, "lista do kpis.sql, O08"). Li apenas as referências a ele nos documentos da pasta `operacao/`; não li as consultas SQL. A liquidez por bairro e categoria aparece no O03, §6, como rascunho não executado.

## Transporte por aplicativo em 03/12/2026

O levantamento cobre automóveis nas cinco praças candidatas. Os arts. 11-A e 11-B da Lei 12.587/2012 são a referência federal para competência local e requisitos do motorista. A Lei 15.432/2026 foi publicada em 14/06/2026. Seu art. 38 altera a definição do art. 4º, X, da Lei 12.587, e seu art. 44 fixa a entrada em vigor após um ano da publicação. A revisão da expansão deve conferir a redação aplicável à data da operação. [Lei 12.587 consolidada](https://www2.camara.leg.br/legin/fed/lei/2012/lei-12587-3-janeiro-2012-612248-normaatualizada-pl.html) · [Lei 15.432](https://www2.camara.leg.br/legin/fed/lei/2026/lei-15432-13-junho-2026-799355-publicacaooriginal-179916-pl.html)

| Praça | Evidência documental | Verificação para um recorte comercial |
|---|---|---|
| Rio de Janeiro | O Decreto Rio 48.612/2021 tratou do credenciamento de aplicativos e motoristas. Na representação 0055524-16.2019.8.19.0000, o TJRJ declarou inconstitucionais partes do decreto, incluindo a previsão de preço público percentual no art. 6º. [Acórdão do TJRJ](https://www3.tjrj.jus.br/gedcacheweb/default.aspx?GEDID=00044D3923CE29B7551F96BE6831F2D1B5DAC513181D1B4C&UZIP=1#page=22) | Confirmar com a SMTR o procedimento atual de credenciamento, os dispositivos aplicados e as cobranças vigentes antes de estimar o custo. |
| Brasília | A Lei Distrital 5.691/2016 e o Decreto 42.011/2021 tratam do STIP/DF. Os arts. 9º a 12 do decreto preveem autorização prévia, matriz ou filial no DF, cadastro fiscal e Certificado Anual de Autorização da operadora. [Lei distrital](https://www.sinj.df.gov.br/sinj/Norma/505697248c404143ae288de24a79d1e3/Lei_5691_02_08_2016.html) · [Decreto distrital](https://www.sinj.df.gov.br/sinj/Norma/573a1935fcbe4663a8741a3e707a217f/Decreto_42011_19_04_2021.html) | Verificar se a estrutura da operadora atende ao procedimento da SEMOB/DF e arquivar o certificado válido para o recorte. |
| Fortaleza | A Etufor aponta a Lei 10.751/2018 e o Decreto 14.285/2018 para o credenciamento das plataformas. A orientação publicada em 2026 informa vistoria anual de automóveis e atendimento a quem começa a operar. [Legislação citada pela Etufor](https://www.fortaleza.ce.gov.br/noticias/etufor-divulga-calendario-de-vistorias-para-veiculos-por-aplicativo-em-2021) · [Vistoria em 2026](https://www.fortaleza.ce.gov.br/noticias/etufor-convoca-motoristas-de-aplicativos-com-placa-final-2-para-vistoria-em-abril-processo-pode-ser-feito-on-line) | Confirmar o procedimento atual da plataforma e a validade da vistoria de cada veículo do piloto. |
| Salvador | A Lei 9.488/2019 atribui à SEMOB a normatização e fiscalização do STIP. O Decreto 32.318/2020 regulamenta o serviço. [Câmara Municipal](https://www.cms.ba.gov.br/noticias/prefeito-sanciona-lei-dos-aplicativos-aprovada-pela-camara) · [Decreto publicado no Diário Oficial, cópia do Cremeb](https://www.cremeb.org.br/wp-content/uploads/2020/04/lsp_cedb806866f44c8b4b99177fcbdb2b6b_020420-115924.pdf#page=1) | Confirmar com a SEMOB o processo de cadastro e autorização da operadora e os requisitos atuais de veículos. |
| Belo Horizonte | A SUMOB publica o procedimento de credenciamento da operadora como OTIR, a lista de operadores e as referências ao Decreto 18.363/2023 e à Portaria SUMOB 42/2023. [Credenciamento e atos publicados pela PBH](https://prefeitura.pbh.gov.br/sumob/otir) | Conferir o ato vigente da operadora e as condições aplicáveis ao corredor e aos veículos. |

A decisão por praça depende de enquadramento fiscal, posturas, conectividade em campo, oferta e demanda local. Antes de escolher praça, Produto e Operações precisam da medição de liquidez do piloto de origem. Antes da primeira oferta de transporte, arquivar o ato aplicável à modalidade, à operadora e à área, junto com as comprovações do primeiro turno. Para transporte contratado, conferir também o contrato do operador e se permite o fluxo do WorkEasy. [Transporte por operador contratado](../../operacao/15-mobilidade-de-prestadores.md) · [Pacote de ativação O18](../../operacao/18-pacote-de-ativacao.md)

## ISS para intermediação e transporte

Consulta documental de 03/12/2026. A lista da LC 116/2003 inclui a intermediação de contratos no subitem 10.02, a intermediação de bens móveis ou imóveis no 10.05 e outros serviços de transporte de natureza municipal no 16.02. O art. 3º vincula, como regra geral, a incidência ao estabelecimento ou domicílio do prestador. O inciso XIX trata dos serviços do item 16 onde o transporte é executado. Os arts. 8º e 8º-A fixam o teto de 5% e o piso geral de 2%, observadas as exceções legais. A legislação local detalha as rubricas e as alíquotas. [LC 116/2003 compilada](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp116.htm)

| Praça | Referência para intermediação | Referência para transporte municipal |
|---|---|---|
| Rio de Janeiro (RJ) | A alíquota genérica do art. 33, I, é 5%. | O art. 33, II, prevê 2% para hipóteses específicas, entre elas transporte coletivo de passageiros e táxi por cooperativas de autônomos. Conferir o código e a regra da modalidade pretendida. [Lei 691/1984 consolidada até 28/02/2026, art. 33](https://mail.camara.rj.gov.br/APL/Legislativos/contlei.nsf/b24a2da5a077847c032564f4005d4bf2/eda5d6a190cd4993032576ac00738dc8/%24FILE/1%20LEIS%20-%20REDA%C3%87%C3%83O%20ATUAL%20atualizado%20at%C3%A9%2028.02.2026.pdf) |
| Brasília (DF) | 2% para o 10.05 pelo art. 38, I, alínea i. O 10.02 segue a referência geral de 5% do inciso II. | O 16.02 segue a referência geral de 5%. O art. 38, I, alínea l, trata do transporte público coletivo sob concessão ou permissão no 16.01. [Decreto 25.508/2005, art. 38 e Anexo I](https://www.sinj.df.gov.br/sinj/Norma/46110/Decreto_25508_19_01_2005.html) |
| Fortaleza (CE) | Os subitens locais 10.2 e 10.5 seguem a referência geral de 5% do art. 245, III. | O subitem local 16.3 descreve outros transportes municipais e segue a referência geral de 5%. Os subitens locais 16.1 e 16.2 tratam do transporte coletivo e têm previsão específica de 2%. [Código Tributário consolidado até a LC 452/2025, art. 245 e Anexo I](https://www.sefin.fortaleza.ce.gov.br/anexoCT/24/fak3yj2cw.3541423/pdf/C%C3%B3digo%20Tribut%C3%A1rio%20do%20Munic%C3%ADpio%20de%20Fortaleza%20atualizado%20at%C3%A9%20Dez-2025%20-%20LC%20452-2025#page=87) · [Portal Sefin](https://www.sefin.fortaleza.ce.gov.br/Canal/16/Generico/18/Ler) |
| Salvador (BA) | A Sefaz informa 5% como alíquota geral. O CTISS indica 5% para o código 1005-0/01, que descreve intermediação de bens móveis. | Os códigos 1602-0/01 e 1602-0/02 do CTISS trazem 5% e descrevem mudança e transporte de bens. Confirmar o código para passageiros. [Portal Sefaz](https://www2.sefaz.salvador.ba.gov.br/servico/informacoes-iss) · [Decreto 33.434/2021, anexo atualizado até o Decreto 41.037/2025](https://www2.sefaz.salvador.ba.gov.br/storage/9594/Dec-n%C2%BA-33.434--2021--C%C3%B3digo-de-Tributa%C3%A7%C3%A3o-e-NFTS-e-At%C3%A9-Dec.-35.243%2C-39.746-e-41.037.pdf) |
| Belo Horizonte (MG) | 3% para 10.02 e 10.05 pelo art. 14, III, alínea b. | O art. 14, IV, prevê alíquota residual de 5%. Conferir o código de tributação e o tratamento da modalidade de transporte. [Lei 8.725/2003 consolidada, art. 14](https://fazenda.pbh.gov.br/internet/legislacao/findkey.asp?key=L8725) |
| São Paulo (referência) | 2% para intermediação, via plataforma digital, de transporte de passageiros no 10.05. Para pessoa jurídica, a tabela vincula a atividade ao código 06301 e à NFS-e. | A referência a 06301 descreve a intermediação. Conferir o código e o regime do prestador que executa o transporte. [Lei 13.701/2003 consolidada, art. 16, I, alínea o](https://legislacao.prefeitura.sp.gov.br/lei-13701-de-24-de-dezembro-de-2003/consolidado) · [Anexo da IN SF/SUREM 19/2021](https://legislacao.prefeitura.sp.gov.br/instrucao-normativa-secretaria-municipal-da-fazenda-sf-surem-19-de-22-de-dezembro-de-2021/anexo/61f1544a1411920679f880ac/Anexo%20da%20Instru%C3%A7%C3%A3o%20Normativa%20SF-SUREM%20n%C2%BA%2019_2021.pdf#page=4) |

Para validar o critério fiscal de entrada, o contador precisa confrontar os contratos e o fluxo financeiro do WorkEasy com a legislação vigente na data de abertura. A validação identifica a atividade, o prestador, o município de incidência, o código na NFS-e, a alíquota, o regime, a base de cálculo e o responsável por eventual retenção para cada componente. Conferir separadamente a remuneração da plataforma, a corrida ou o voucher, a assinatura e o serviço principal do catálogo.

## Viabilidade locacional e licenciamento

Consulta documental em 04/12/2026. A análise municipal considera a atividade e a forma como ela é exercida no endereço. Produto e Operações precisam definir se haverá estabelecimento, atividade no endereço do contratante ou uso de espaço público em cada recorte.

| Praça | Procedimento e fonte oficial |
|---|---|
| Rio de Janeiro | A Consulta Prévia de Local (CPL) do Carioca Digital verifica se a atividade é admitida no endereço pelas regras de zoneamento e uso do solo. O portal orienta a emissão do Alvará de Licença de Estabelecimento conforme a atividade. [Carta de serviços da Prefeitura](https://carioca.rio/servicos?gestores=1403-secretaria-municipal-de-fazenda-coordenadoria-de-licenciamento-e-fiscalizacao&temas=empresas-e-autonomos) |
| Brasília | A análise da Viabilidade de Localização considera uso e ocupação do solo, aspectos urbanísticos, ambientais, horários e preservação. A Lei Distrital 5.547/2015 prevê ainda tratamento para empresas que atuam sem estabelecimento, inclusive requisitos próprios para uso de espaço público. [Lei Distrital 5.547/2015, arts. 4º, 5º, 16 e 30](https://www.sinj.df.gov.br/sinj/Norma/bab56a3f344a41898d8a5136641f268c/Lei_5547_06_10_2015.html) |
| Fortaleza | A Consulta de Adequabilidade Locacional verifica se a atividade é permitida para o imóvel. O Decreto 15.114/2021 regulamenta o alvará instituído pelo Código da Cidade (LC 270/2019) e a classificação de risco. [Consulta da SEUMA](https://portal.seuma.fortaleza.ce.gov.br/fortalezaonline/portal/inicioconsultaviabilidade.jsf) · [Decreto 15.114/2021](https://urbanismoemeioambiente.fortaleza.ce.gov.br/images/urbanismo-e-meio-ambiente/legislacao-municipal/decreto_15114_de_09_de_setembro_de_2021.pdf#page=1) |
| Salvador | A SEDUR analisa a possibilidade de exercer a atividade no endereço. A Sefaz vincula a emissão do Alvará de Funcionamento à viabilidade locacional. A JUCEB publica o roteiro para solicitar a viabilidade pela REDESIM. A referência municipal foi conferida no resultado indexado, pois o portal retornou HTTP 503 na leitura direta em 04/12. [Balcão Único da Sefaz](https://www2.sefaz.salvador.ba.gov.br/perguntas-frequentes/balcao-unico) · [Pedido de viabilidade na JUCEB](https://www.ba.gov.br/juceb/home/passo-a-passo/processos-digitais/solicitar-o-pedido-de-viabilidade) |
| Belo Horizonte | A Consulta de Viabilidade informa as atividades admitidas no endereço e as condicionantes. A PBH orienta análise manual quando a consulta eletrônica retorna negativa ou sujeita a análise específica. O resultado orienta a modalidade de Alvará de Localização e Funcionamento (ALF) aplicável. [Consulta de Viabilidade](https://prefeitura.pbh.gov.br/empreendedor/abrir-minha-empresa/consulta-de-viabilidade) · [Modalidades de ALF](https://prefeitura.pbh.gov.br/empreendedor/abrir-minha-empresa/alvara-localizacao-funcionamento) |

Para validar o critério, registrar o endereço ou a forma de atuação, as atividades declaradas, o protocolo com resultado, as condicionantes e a validade do ato aplicável ou a base da dispensa. Se o corredor incluir um ponto de encontro em espaço público, verificar eventual ato de uso do local com a autoridade competente. Para operar transporte, arquivar também o ato próprio da modalidade e da operadora. A consulta documental ficou sem pedido de licenciamento e sem escolha de praça.

## Uso de Pix nas praças candidatas

Consulta ao Banco Central em 03/12/2026. A comparação usa outubro de 2025 e de 2026, com o mesmo mês de referência nas cinco candidatas e em São Paulo. A extração filtra explicitamente `AnoMes` e os códigos IBGE porque o parâmetro `DataBase` também pode retornar meses posteriores. Os seis resultados de outubro de 2026 coincidiram com uma extração mais ampla filtrada localmente. [Catálogo BCB, licença ODbL](https://dadosabertos.bcb.gov.br/dataset/pix) · [Consulta de outubro de 2025](<https://olinda.bcb.gov.br/olinda/servico/Pix_DadosAbertos/versao/v1/odata/TransacoesPixPorMunicipio(DataBase=@DataBase)?@DataBase=%27202510%27&$format=json&$filter=AnoMes%20eq%20202510%20and%20%28Municipio_Ibge%20eq%203304557%20or%20Municipio_Ibge%20eq%205300108%20or%20Municipio_Ibge%20eq%202304400%20or%20Municipio_Ibge%20eq%202927408%20or%20Municipio_Ibge%20eq%203106200%20or%20Municipio_Ibge%20eq%203550308%29&$select=AnoMes,Municipio_Ibge,Municipio,QT_PagadorPF,QT_PagadorPJ,VL_PagadorPF,VL_PagadorPJ,QT_PES_PagadorPF&$top=30>) · [Consulta de outubro de 2026](<https://olinda.bcb.gov.br/olinda/servico/Pix_DadosAbertos/versao/v1/odata/TransacoesPixPorMunicipio(DataBase=@DataBase)?@DataBase=%27202610%27&$format=json&$filter=AnoMes%20eq%20202610%20and%20%28Municipio_Ibge%20eq%203304557%20or%20Municipio_Ibge%20eq%205300108%20or%20Municipio_Ibge%20eq%202304400%20or%20Municipio_Ibge%20eq%202927408%20or%20Municipio_Ibge%20eq%203106200%20or%20Municipio_Ibge%20eq%203550308%29&$select=AnoMes,Municipio_Ibge,Municipio,QT_PagadorPF,QT_PagadorPJ,VL_PagadorPF,VL_PagadorPJ,QT_PES_PagadorPF&$top=30>)

| Praça | Código IBGE | Pix enviados por PF, out/2025 | Pix enviados por PF, out/2026 | Variação anual PF | Pix enviados por PJ, out/2026 |
|---|---:|---:|---:|---:|---:|
| Rio de Janeiro (RJ) | 3304557 | 202.504.886 | 235.554.443 | +16,3% | 26.073.980 |
| Brasília (DF) | 5300108 | 89.430.933 | 101.737.545 | +13,8% | 20.841.164 |
| Fortaleza (CE) | 2304400 | 95.779.896 | 111.037.108 | +15,9% | 8.041.548 |
| Salvador (BA) | 2927408 | 102.411.976 | 117.475.070 | +14,7% | 6.973.967 |
| Belo Horizonte (MG) | 3106200 | 65.959.059 | 75.457.624 | +14,4% | 15.747.728 |
| São Paulo (referência) | 3550308 | 316.171.743 | 370.002.749 | +17,0% | 263.702.748 |

As colunas usam `QT_PagadorPF` e `QT_PagadorPJ` do Banco Central e medem operações liquidadas no SPI pelo lado pagador. O crescimento compara a contagem de PF entre os dois meses. Esses agregados cobrem pagamentos e transferências de vários tipos e permitem que o mesmo pagador apareça em várias transações. Medir a demanda do WorkEasy e a conversão de pagamento requer dados do piloto.

## Conectividade domiciliar nas praças candidatas

A tabela 9942 do SIDRA traz estimativas preliminares da amostra do Censo 2022. A consulta de 03/12/2026 usa o total de idades e de cor ou raça. O denominador é o número estimado de moradores em domicílios particulares permanentes ocupados de cada município. As seis proporções coincidiram com a divisão entre as contagens publicadas, com diferença de até 0,01 ponto percentual por arredondamento. [Tabela 9942](https://sidra.ibge.gov.br/tabela/9942) · [Consulta por município](https://apisidra.ibge.gov.br/values/t/9942/n6/3304557,5300108,2304400,2927408,3106200,3550308/v/382,1000382/p/2022/c2072/77584,77585/c86/95251/c58/95253) · [Apresentação do IBGE](https://agenciadenoticias.ibge.gov.br/media/com_mediaibge/arquivos/4e756229ac119493b5d359f7f4a0d95f.pdf#page=21)

| Praça | Moradores em domicílios com internet | Proporção dos moradores |
|---|---:|---:|
| Rio de Janeiro (RJ) | 5.699.035 | 92,29% |
| Brasília (DF) | 2.687.429 | 96,20% |
| Fortaleza (CE) | 2.240.502 | 92,40% |
| Salvador (BA) | 2.197.787 | 91,27% |
| Belo Horizonte (MG) | 2.174.796 | 94,30% |
| São Paulo (referência) | 10.730.555 | 94,11% |

O indicador descreve moradores com conexão em casa em 2022. Qualidade do sinal, disponibilidade de dados móveis e recuperação de sessão no corredor precisam de teste no recorte e nos aparelhos do piloto.

## Estabelecimentos formais por atividade

Consulta em 03/12/2026 à tabela 9528 do SIDRA, variável 706 (unidades locais), para 2024. A extração usa cinco classes CNAE 2.0 e os mesmos seis códigos IBGE do recorte de Pix. A API Agregados do IBGE retornou as mesmas 30 contagens. A tabela 9510 também permite o recorte municipal, com detalhe até divisão CNAE. [Consulta SIDRA 9528](https://apisidra.ibge.gov.br/values/t/9528/n6/3304557,5300108,2304400,2927408,3106200,3550308/v/706/p/2024/c12762/117757,117355,117356,117295,117492) · [API Agregados 9528](https://servicodados.ibge.gov.br/api/v3/agregados/9528/metadados) · [CEMPRE 2024, notas técnicas](https://biblioteca.ibge.gov.br/visualizacao/livros/liv102287.pdf)

| Praça | Limpeza 81.21-4 | Elétrica 43.21-5 | Hidráulica e afins 43.22-3 | Instalação de equipamentos 33.29-5 | Táxi 49.23-0 |
|---|---:|---:|---:|---:|---:|
| Rio de Janeiro (RJ) | 1.204 | 1.903 | 1.631 | 274 | 465 |
| Brasília (DF) | 541 | 1.160 | 592 | 136 | 163 |
| Fortaleza (CE) | 156 | 684 | 389 | 158 | 129 |
| Salvador (BA) | 181 | 592 | 378 | 99 | 159 |
| Belo Horizonte (MG) | 538 | 892 | 596 | 147 | 161 |
| São Paulo (referência) | 2.086 | 5.420 | 4.061 | 1.140 | 739 |

A tabela conta estabelecimentos pela atividade econômica principal. A classe 43.22-3 inclui ventilação e refrigeração. A classe 33.29-5 abrange montagem de móveis e instalação de outros equipamentos. A classe 49.23-0 reúne unidades em transporte rodoviário de táxi. O CEMPRE exclui MEIs e cobre atividade formal. O recrutamento ainda precisa medir pessoas habilitadas e disponíveis por ocupação, corredor, bairro e janela. [Detalhamento de montagem de móveis na CNAE](https://ftp.ibge.gov.br/Informacoes_Gerais_e_Referencia/Classificacoes/CNAE/cnae2_2/cnae2_2_subclasses_20150609.pdf#page=298)

## Parte (a): critérios de entrada numa cidade

Os limiares abaixo são propostas `[proposta]` ou ficam em aberto. Nenhum limiar veio de fonte externa.

| # | Critério | O que mede | Fonte e limite | Situação nesta pesquisa |
|---|---|---|---|---|
| 1 | Contexto da demanda | População total e urbana, renda domiciliar por pessoa e escala econômica municipal | IBGE, estimativa de população de 2026, Censo 2022 (SIDRA 9923 e 10295) e PIB de 2023. | [Perfil comparável das cinco candidatas](#parte-b-candidatas). Demanda e limiar de entrada dependem do piloto. |
| 2 | Atividade formal por categoria | Unidades locais por classe CNAE no município | CEMPRE 2024, SIDRA 9528, variável 706. Cobre estabelecimentos formais e exclui MEIs. | [Cinco classes nas candidatas](#estabelecimentos-formais-por-atividade). A oferta apta por ocupação e bairro precisa de recrutamento e verificação. |
| 3 | Regulação municipal | ISS (enquadramento, alíquota e local de incidência), código de posturas e, se a categoria incluir transporte, licença de transporte por aplicativo | LC 116/2003, Lei 12.587/2012 e normas locais. | Levantamento de [ISS](#iss-para-intermediação-e-transporte), [viabilidade do endereço](#viabilidade-locacional-e-licenciamento) e [transporte](#transporte-por-aplicativo-em-03122026) nas cinco candidatas. Restam a validação fiscal, a análise do recorte definido e os atos aplicáveis. |
| 4 | Pagamento Pix | Transações Pix liquidadas por pagadores no município | Banco Central, recurso "Transações Pix por Município", por código IBGE e tipo de pagador. | [Contagens de outubro de 2025 e 2026](#uso-de-pix-nas-praças-candidatas). A taxa de uso do Pix pelos clientes do WorkEasy depende do piloto. |
| 5 | Conectividade | Moradores com internet em casa e condições de conexão em campo | IBGE, Censo 2022, SIDRA 9942, amostra por município. A qualidade da conexão no trajeto depende de teste local. | [Acesso domiciliar nas cinco praças](#conectividade-domiciliar-nas-praças-candidatas). Aceite móvel pendente. |
| 6 | Liquidez medida no bairro-piloto | Pedidos válidos com proposta qualificada dentro de 2 h (G3, meta interna, nunca prometida ao cliente) | O01, linha 38 e linha 219: G3 de 70% ou mais, com no mínimo 30 pedidos válidos na janela. Regra de expansão de distrito: duas semanas seguidas com G3 de 70% ou mais e ao menos 8 pedidos válidos por semana (O01, linha 180, §3.4, `[proposta]`). Liquidez por categoria e distrito: O03, §6 (rascunho não executado). | Regra existe só para distritos de São Paulo. |
| 7 | Oferta de prestadores aptos | Quantos prestadores aprovados por ocupação e bairro | O01, linha 201, estimativa do próprio plano: entre 5 e 7,5 aptos por ocupação e distrito para o pedido chegar a 3 propostas (resposta de 40% a 60%). Não há medição. | Ponto de partida, por categoria. |
| 8 | Concorrência observável | Apps e plataformas que já atendem a categoria no município | Buscas (ver parte c). Não há base que liste isso por cidade. | Só pistas. |
| 9 | Política da ocupação | Se a ocupação é regulamentada por conselho | O catálogo define a política por ocupação (PREAMBLE, §1). O critério não depende da cidade. | Não aplicado nesta pesquisa. |

Regra de decisão proposta (`[proposta]`, não aprovada):
- Entrar numa cidade só depois de a liquidez (critério 6) estar medida e atendida no bairro-piloto da cidade de origem, e de haver um novo bairro-piloto na cidade candidata.
- Para cada categoria a ser ativada, ter no bairro-piloto prestadores aptos dentro da faixa do critério 7 (5 a 7,5 por ocupação e bairro).
- Ter a alíquota de ISS e o lugar da incidência confirmados pelo contador para as categorias ativadas (critério 3).
- Ter a leitura de Pix e de conectividade do município (critérios 4 e 5) antes de definir o canal de pagamento e de atendimento.

Não defini limiares numéricos de população, PIB ou Pix. Isso depende de dados ainda não obtidos.

## Parte (b): candidatas

As cinco candidatas são as mais populosas entre as oito cidades consultadas fora de São Paulo. São Paulo entra como referência. O PIB per capita vem da base oficial de 2023, que usa a população do Censo 2022 enviada ao TCU com atualizações territoriais. A estimativa de população de 2026 é uma coluna com referência própria. Os totais de PIB coincidiram no arquivo TXT e na planilha do IBGE, até a precisão publicada. [Estimativa de população 2026](https://apisidra.ibge.gov.br/values/t/6579/n6/3304557,5300108,2304400,2927408,3106200,3550308,1302603,4106902,2611606/v/9324/p/2026) · [Base de PIB dos Municípios 2010–2023](https://ftp.ibge.gov.br/Pib_Municipios/2022_2023/base/base_de_dados_2010_2023_txt.zip) · [Tabelas do PIB 2023](https://ftp.ibge.gov.br/Pib_Municipios/2022_2023/xlsx/tabelas_completas_2023.xlsx)

| Cidade (UF) | População estimada em 2026 | PIB de 2023 (R$ mil) | PIB per capita de 2023 (R$) |
|---|---:|---:|---:|
| Rio de Janeiro (RJ) | 6.731.133 | 418.462.360 | 67.371,97 |
| Brasília (DF) | 3.009.996 | 365.669.108 | 129.790,44 |
| Fortaleza (CE) | 2.582.360 | 86.939.832 | 35.796,74 |
| Salvador (BA) | 2.559.945 | 76.698.777 | 31.724,15 |
| Belo Horizonte (MG) | 2.415.451 | 130.197.671 | 56.227,29 |
| São Paulo (referência) | 11.911.337 | 1.066.825.105 | 93.156,23 |

Reservas, pela mesma fonte: Manaus (AM), 2.327.101 habitantes, PIB de R$ 127.649.795 mil em 2023. Curitiba (PR), 1.832.183 habitantes, PIB de R$ 120.065.276 mil. Recife (PE), 1.588.983 habitantes, PIB de R$ 66.351.305 mil.

### População urbana e renda domiciliar

A população é do universo do Censo 2022. A tabela 10295 usa a amostra do mesmo Censo, no total de sexo, cor ou raça e idade. O rendimento mensal domiciliar por pessoa está em valores nominais de 2022. O recorte exclui pensionistas, empregados domésticos e seus parentes, conforme a definição da tabela. [População urbana, SIDRA 9923](https://apisidra.ibge.gov.br/values/t/9923/n6/3304557,5300108,2304400,2927408,3106200,3550308/v/93,1000093/p/2022/c1/6795,1,2) · [Renda domiciliar, SIDRA 10295](https://apisidra.ibge.gov.br/values/t/10295/n6/3304557,5300108,2304400,2927408,3106200,3550308/v/13431,13534/p/2022/c2/6794/c86/95251/c58/95253)

| Praça | População urbana em 2022 | População total em 2022 | Renda média mensal por pessoa (R$) | Renda mediana mensal por pessoa (R$) |
|---|---:|---:|---:|---:|
| Rio de Janeiro (RJ) | 6.211.164 | 6.211.223 | 2.515,32 | 1.212,00 |
| Brasília (DF) | 2.718.082 | 2.817.381 | 2.999,18 | 1.495,00 |
| Fortaleza (CE) | 2.428.708 | 2.428.708 | 1.668,98 | 900,00 |
| Salvador (BA) | 2.417.678 | 2.417.678 | 1.770,35 | 887,50 |
| Belo Horizonte (MG) | 2.315.560 | 2.315.560 | 2.748,85 | 1.441,00 |
| São Paulo (referência) | 11.434.786 | 11.451.999 | 2.713,36 | 1.340,00 |

PIB per capita mede produção econômica por habitante. A renda domiciliar mediana descreve a posição central da distribuição entre os moradores do recorte. A escolha de bairro e as estimativas de demanda exigem dados locais do piloto.

## Parte (c): cada candidata

### Rio de Janeiro (RJ)

- **Regulação municipal relevante:**
  - [Referência normativa de ISS](#iss-para-intermediação-e-transporte).
  - Código de posturas para serviço a domicílio: [incerto]. Não pesquisei.
  - Transporte por aplicativo: conferir o procedimento municipal à luz do acórdão do TJRJ. [Atualização de mobilidade](#transporte-por-aplicativo-em-03122026)
- **Concorrência observável:**
  - GetNinjas tem páginas de diarista e de eletricista no Rio (trechos de busca). As páginas mostram média de avaliação e número de avaliações, que são declarações da própria empresa; não conferi.
  - Parafuzo aparece em loja de app com diarista e menção a eletricista e encanador (mwm.ai, trecho de busca).
  - Engehall, empresa de eletricista, declara mais de 20 anos de mercado em site próprio (trecho de busca). É declaração da empresa.
  - OLX tem categoria de serviços no Rio, com anúncios individuais e sem triagem (trecho de busca).
- **Risco principal:** concorrência de plataformas nacionais já presentes, com custo de aquisição de cliente não medido. Pela estimativa do O01 (critério 7), cada categoria precisaria de 5 a 7,5 prestadores aptos por bairro. Na escala do Rio, a oferta necessária multiplica-se pelo número de bairros ativados.

### Brasília (DF)

- **Regulação municipal relevante:**
  - [Referência normativa de ISS](#iss-para-intermediação-e-transporte).
  - Transporte por aplicativo: autorização anual da operadora no STIP/DF. [Atualização de mobilidade](#transporte-por-aplicativo-em-03122026)
  - Código de posturas: [incerto].
- **Concorrência observável:**
  - Não achei app local confirmado de eletricista ou diarista no DF.
  - Parafuzo: artigo do Olhar Digital de 12/03/2021 descreve limpeza e outros serviços. Cobertura no DF não confirmada (trecho de busca).
  - Maria Brasileira: app de limpeza e cuidados, com contratação pelo celular, segundo a App Store (trecho de busca). Cobertura no DF não confirmada.
  - Clickasa Services: app para cuidar da casa e pequenos reparos, segundo a App Store (trecho de busca). Função e cobertura não confirmadas.
  - Classificados (OLX, Cronoshare) e vagas de diarista dominam os resultados.
- **Risco principal:** a ausência de apps visíveis nas buscas pode indicar oferta menor ou menor visibilidade, e as fontes não permitem distinguir os dois casos. O enquadramento tributário e a autorização do DF dependem da estrutura da operadora e do recorte escolhido.

### Fortaleza (CE)

- **Regulação municipal relevante:**
  - [Referência normativa de ISS](#iss-para-intermediação-e-transporte).
  - Transporte por aplicativo: credenciamento e vistoria pela Etufor. [Atualização de mobilidade](#transporte-por-aplicativo-em-03122026)
  - Código de posturas: [incerto].
- **Concorrência observável:**
  - GetNinjas é um site nacional de diaristas e outros serviços, e declara mais de 250 mil pedidos por mês (declaração própria, trecho de busca). Não achei página específica de Fortaleza nos resultados.
  - Não achei app local confirmado de diarista ou eletricista em Fortaleza.
  - Como referência de outro estado, o governo do Paraná lançou um app para contratar trabalhadores autônomos, incluindo diaristas (bemparana.com.br, trecho de busca). Não se aplica a Fortaleza.
- **Risco principal:** a oferta de prestadores aptos por categoria não foi medida. Sem esse número, o modelo de duas a três propostas por pedido não tem base.

### Salvador (BA)

- **Regulação municipal relevante:**
  - [Referência normativa de ISS](#iss-para-intermediação-e-transporte).
  - Transporte por aplicativo: cadastro e autorização do STIP pela SEMOB. Código de posturas [incerto]. [Atualização de mobilidade](#transporte-por-aplicativo-em-03122026)
- **Concorrência observável:**
  - GetNinjas tem página de diarista para faxina padrão em Salvador (trecho de busca).
  - Cronoshare tem página de faxineira em Salvador com estimativa de preço da própria plataforma: mediana perto de R$ 87, faixa de R$ 69 a R$ 108 (trecho de busca). Não conferi.
  - Parafuzo declara atender mais de 200 cidades brasileiras, mas o trecho de busca não cita Salvador. Cobertura não confirmada.
  - Classificados em OLX e Cronoshare.
- **Risco principal:** a cobertura dos concorrentes em Salvador não foi confirmada. Se a faixa de preço de referência ficar perto de R$ 87 por faxina, a assinatura Pro de R$ 49 por mês pesa mais para o prestador. Isso só se resolve com dado de piloto. A alíquota de ISS também precisa ser confirmada.

### Belo Horizonte (MG)

- **Regulação municipal relevante:**
  - [Referência normativa de ISS](#iss-para-intermediação-e-transporte).
  - Transporte por aplicativo: credenciamento da operadora como OTIR pela SUMOB. [Atualização de mobilidade](#transporte-por-aplicativo-em-03122026)
  - Código de posturas: [incerto].
- **Concorrência observável:**
  - Engehall oferece função de despacho "Eletricista Perto de Mim" (site próprio, trecho de busca). A empresa declara chegada média de 60 a 90 minutos. É dado dela; não conferi.
  - S.O.S do Lar aparece na Solutudo como prestador de eletricista e de eletrodomésticos (trecho de busca).
  - Classificados da OLX para serviços em BH (trecho de busca).
  - Preço de referência de diarista: o Diário do Comércio (trecho de busca) informa média de R$ 190, com alta de 3,26% em 12 meses a partir de R$ 184 em agosto de 2025. Fonte secundária; não conferi.
- **Risco principal:** operadores locais com despacho próprio, sobretudo em eletricista, que já atendem demanda de urgência. Uma entrada do WorkEasy teria de competir com eles em preço e tempo de chegada, sem dado de liquidez.

## Parte (c): ordem preliminar

A ordem abaixo é uma proposta `[proposta]`, não um ranking estatístico. Ela se apoia em dados parciais; em especial, a primeira posição de Brasília depende da ausência de concorrência encontrada nas buscas, o que é evidência fraca.

1. **Brasília (DF):** escala grande (3,0 milhões de habitantes) e PIB de 2023 de R$ 365,7 bilhões. Nas buscas, não achei app local confirmado. A ativação exige validação fiscal e certificado da operadora.
2. **Belo Horizonte (MG):** 2,4 milhões de habitantes e PIB de 2023 de R$ 130,2 bilhões. Há operador local com despacho de eletricista, o que pode indicar demanda e concorrência ao mesmo tempo.
3. **Rio de Janeiro (RJ):** maior escala (6,7 milhões de habitantes; PIB de 2023 de R$ 418,5 bilhões), mas com plataformas nacionais já presentes. Deve ter o maior custo de aquisição de cliente das cinco, mas isso não foi medido.
4. **Fortaleza (CE):** 2,6 milhões de habitantes e PIB de 2023 de R$ 86,9 bilhões. Poucas evidências de concorrência local.
5. **Salvador (BA):** 2,6 milhões de habitantes e PIB de 2023 de R$ 76,7 bilhões. Cobertura de concorrentes e enquadramento de ISS a confirmar.

Pré-condições para qualquer cidade, antes de estudo de campo:
- Liquidez de São Paulo medida: G3 de 70% ou mais por duas semanas seguidas, com ao menos 8 pedidos válidos por semana (regra `[proposta]` do O01, linha 180).
- Dados em aberto para a decisão de praça incluem a contagem de prestadores disponíveis por ocupação e bairro, a alíquota de ISS confirmada e a conectividade móvel no recorte do piloto.
- Parecer sobre ISS e intermediação (ver perguntas).

## Parte (d): regra do plano

**Atualização de 21/12/2026 (plano LO-06).** A regra de outra cidade agora existe e está no O08 (`docs/operacao/08-metricas-e-portoes.md`, adendo "os 4 níveis de portão"), com placar no admin (Painel, "Portões de abertura") e nas consultas Q14 a Q16 de `kpis.sql`. Ela substitui a proposta abaixo de aplicar a regra de distrito a um bairro-piloto da cidade nova. Corrida própria fora de São Paulo não entra (plano, decisão 17). O país seguinte, quando houver portão, é Portugal, só com serviços. Os itens a seguir ficam como histórico da pesquisa de 08/11.

- O O01 define a regra de expansão para distritos de São Paulo: duas semanas seguidas com G3 de 70% ou mais e ao menos 8 pedidos válidos por semana (`[proposta]`, linha 180, §3.4).
- O O03 repete a regra (linha 68) e pede que a liquidez seja medida pelo relógio do G3 (linha 21).
- Para outra cidade, o plano não escreve regra. A proposta é aplicar a mesma regra a um bairro-piloto da nova cidade e só depois ativar mais categorias.
- A liquidez por bairro e categoria ainda não existe no banco: o O03 diz que a consulta da seção 6 é rascunho não executado (linha 21).

## Perguntas para o profissional

**Advogado (tributário e municipal):**
1. Quais exceções do art. 3º da LC 116/2003 compilada valem para cada ocupação que atende na casa do cliente e para cada modalidade de transporte pretendida?
2. Como intermediária, a WorkEasy tem obrigação de inscrição ou de retenção de ISS em cada município onde houver pedido?
3. Como fica a transição do ISS para o IBS (LC 214/2025) para uma plataforma que intermedeia serviços em cidades diferentes?
4. Para cada modalidade e corredor pretendidos, qual procedimento local e qual ato de autorização da operadora se aplicam na data de abertura, conforme o art. 11-A da Lei 12.587/2012?
5. Quais leis municipais e códigos de posturas precisam ser checados antes de abrir uma cidade?

**Contador:**
6. Como os contratos e a cobrança do WorkEasy se enquadram nos códigos da NFS-e de cada município? Quais alíquota, base, regime e retenção se aplicam a cada componente do fluxo?
7. Como a cobrança da assinatura e a retenção de tributos afetam a apuração de um prestador que atua em mais de uma cidade?

**Especialista em dados (fonte oficial):**
8. Qual recorte de bairro permite aproximar os indicadores municipais de renda e população das áreas que o piloto realmente cobre?
9. Quais fontes municipais complementam o CEMPRE 2024 na medição de MEIs e prestadores que atuam nas ocupações e bairros do piloto?

**Dono (decisões, não parecer):**
10. Qual o limiar de população, de prestadores e de Pix para entrar numa cidade? Hoje está em aberto.

## Fontes consultadas

Abertas em 08/11/2026:

| # | URL | Norma, artigo ou seção | Resultado |
|---|---|---|---|
| 1 | https://apisidra.ibge.gov.br/values/t/6579/n6/3304557,5300108,2927408,2304400,3106200,1302603,4106902,2611606/v/9324/p/last | IBGE, SIDRA, tabela 6579 (estimativas de população), última referência | Reaberta em 08/11/2026 na verificação independente: população 2026 confere nas oito cidades |
| 2 | https://apisidra.ibge.gov.br/values/t/5938/n6/3304557,5300108,2927408,2304400,3106200,1302603,4106902,2611606/v/37/p/last | IBGE, SIDRA, tabela 5938 (PIB dos municípios), PIB a preços correntes, 2023 | Reaberta na verificação: valores das oito cidades conferem (mil reais) |
| 3 | https://apisidra.ibge.gov.br/values/t/5938/n6/3304557/v/all/p/last | IBGE, SIDRA, tabela 5938, Rio de Janeiro, todas as variáveis | Lida; confirmou o PIB do Rio (R$ 418.462.360 mil) e que nenhuma variável retornada para o Rio tem 'per capita' no nome |
| 4 | https://apisidra.ibge.gov.br/values/t/5938/n6/3304557,5300108,2927408,2304400,3106200,1302603,4106902,2611606/v/498/p/last | IBGE, SIDRA, tabela 5938, variável 498 | Retornou 'Valor adicionado bruto a preços correntes total', não PIB per capita (reconferido) |
| 5 | https://www2.camara.leg.br/legin/fed/leicom/2003/leicomplementar-116-31-julho-2003-492028-publicacaooriginal-1-pl.html | LC 116/2003, art. 3º, caput; art. 8º, inciso II | Lida. Publicação original (DOU de 1/8/2003, data não reconferida). Art. 3º, caput, art. 8º, II, e ausência de art. 8º-A reconferidos |
| 6 | https://www2.camara.leg.br/legin/fed/lei/2018/lei-13640-26-marco-2018-786385-publicacaooriginal-155125-pl.html | Lei 13.640/2018: inciso X do art. 4º da Lei 12.587/2012 (incluído); art. 11-A, caput | Lida. DOU de 27/3/2018 |
| 7 | https://www.camara.leg.br/noticias/1237089-reforma-tributaria-comeca-fase-de-transicao-com-testes-de-novos-impostos-em-2026/ | Agência Câmara, notícia sobre a transição da reforma tributária | Lida. Publicada em 06/01/2026 |
| 8 | https://www.cetic.br/pt/noticia/em-duas-decadas-proporcao-de-lares-urbanos-brasileiros-com-internet-passou-de-13-para-85-aponta-tic-domicilios-2024/ | Cetic.br, TIC Domicílios 2024 | Lida. Publicada em 31/10/2024 |
| 9 | https://dadosabertos.bcb.gov.br/dataset/pix | BCB, Portal de Dados Abertos, "Estatísticas do Pix" | Lida: lista de recursos e licença. Dados não lidos |
| 10 | https://www.bcb.gov.br/estabilidadefinanceira/pixstatistics | BCB, página de estatísticas do Pix | Abriu sem números (a captura trouxe só o título 'Banco Central do Brasil') |
| 11 | https://www.contabilidadezen.com.br/blog/tabela-iss-capitais-brasileiros-2026/ | Fonte secundária: tabela de ISS das capitais, atualizada em 01/07/2026 | Lida. Sem alíquota padrão por capital |

**Falhas de acesso:** cidades.ibge.gov.br (panorama de Rio, HTTP 403); apisidra.ibge.gov.br/desc/t/5938 (HTTP 403); apisidra.ibge.gov.br, tabela 9510 (HTTP 400); seade.gov.br (HTTP 503); agenciadenoticias.ibge.gov.br (nota de rendimento per capita 2022, HTTP 403); anatel.gov.br/dadosabertos/PDA/Acessos/Densidades.pdf (PDF comprimido, ilegível).

**Só em trecho de resultado de busca (não abertos, usados como pista):** sucop.salvador.ba.gov.br (caderno de perguntas e respostas de março de 2026, alíquota de ISS de 3%); getninjas.com.br (páginas de diarista no RJ e em Salvador, e de eletricista no RJ); mwm.ai (Parafuzo); olhardigital.com.br (artigo de 12/03/2021 sobre o Parafuzo); engehall.com.br (RJ e BH); cronoshare.com.br (faxineira em Salvador); apps.apple.com (Maria Brasileira e Clickasa); diariodocomercio.com.br (preço de diarista em BH); bemparana.com.br (app do Paraná); gov.br/nfse (painel municipal e API de alíquotas do ISS); gov.br/anatel (dados abertos); sidra.ibge.gov.br/pesquisa/cempre/tabelas (tabelas do CEMPRE).

**Citados como referência, sem abrir o texto:** LC 214/2025 (texto no Planalto e na Câmara); LC 116/2003 consolidada no Planalto, onde a busca mostrou um art. 8º-A com piso de 2% (não aberto; [incerto]).
