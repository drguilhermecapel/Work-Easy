# J15 · Rastreabilidade jurídica dos ativos e do uso pretendido

> **Rascunho do setor R (Jurídico e Regulatório) para revisão de advogado. Não é parecer jurídico.** Este documento reconcilia evidências do repositório com regimes de titularidade e licença. Ele não transfere direitos, não substitui assinaturas e não supre a revisão profissional pedida na seção 7.

Versão 1 · 03/12/2026 · Âncora: `main` em `8cf0d5475a38a2b9ebf15ee4bbb3c9528e6b9efa` (árvore `0f00ec942daf44c048347971729cf634c81cb49c`), 1.490 arquivos versionados, 755 commits.

[Instrumentos e minutas](16-instrumentos-de-titularidade.md) · [Matriz de permissões (CSV)](17-matriz-de-permissoes.csv) · [Pacote para o advogado](00-pacote-para-advogado.md) · [Decisões, seção 8](../DECISOES.md#8-o-que-só-você-pode-fazer-nesta-ordem)

## 1. Conclusão

**Hoje nenhum instrumento transfere ou licencia direitos sobre os ativos do WorkEasy.** O que existe são evidências de autoria e declarações unilaterais do titular pessoa física. Por isso:

1. **Direitos sustentados (pessoa física).** Guilherme Capel Pasqua pode usar, modificar, avaliar e publicar o código, o catálogo, a documentação e a identidade visual que produziu, na medida em que esses ativos são protegíveis. A titularidade dele é a hipótese mais forte e se apoia em três evidências, nenhuma delas um contrato: a conta GitHub `drguilhermecapel` (dona do repositório, autora de 295 commits e de 99 dos 100 PRs); o aviso `apps/web/LICENSE` e o `bundle.copyright` do Tauri, ambos em nome da pessoa física; e os termos dos fornecedores de IA, que atribuem ao cliente os direitos sobre as saídas, "se houver" [conferir na versão aceita pela conta].
2. **Pessoa jurídica de tecnologia: nenhum direito.** Ela ainda não foi constituída (`DECISOES.md`, seção 8, item 3; `10-sac-e-atendimento.md`, `[RAZÃO SOCIAL]`, `[CNPJ]`). Nenhuma operação em nome dela é sustentada antes do instrumento I-1 (seção 3.5).
3. **Pulso Vital Clínica Médica LTDA: nenhum direito, e nenhuma transferência automática em qualquer sentido.** Não há participação documentada da clínica. Os documentos do projeto exigem separação de marca, pessoas, pacientes e contatos (`DECISOES.md` seção 8 item 3; `operacao/02`, 12.9; `operacao/03`, seção 9). A Lei 9.609/1998, art. 4º, só atribuiria o software à clínica se ele tivesse sido desenvolvido por vínculo com ela ou com recursos dela. A minuta I-2 converte essa ausência em declaração assinada.
4. **Exclusões explícitas.** Ficam fora de qualquer titularidade do WorkEasy: dependências de terceiros (seção 2, A15), dados do OpenStreetMap e seus derivados (A08, ODbL 1.0), modelos de IA de terceiros (A13: **não há pesos próprios**), dados pessoais de usuários (A10) e conteúdo de usuários e profissionais (A11). A licença proprietária do código não cobre nenhum deles.
5. **Licença do código ≠ dados ≠ pesos.** O aviso `LicenseRef-Proprietary` / "All rights reserved" vale só para o que é obra do titular. Não alcança dados de terceiros, extratos OSM, dados pessoais nem modelos acessados por API, e não autoriza treinar modelos com dados de usuários.
6. **Integração OEM e redistribuição a terceiros estão bloqueadas.** Faltam a PJ, a cessão, a busca de marca no INPI, a confirmação do titular do domínio e uma transação concreta revisada por advogado (seção 7).

## 2. Inventário reconciliado

Legenda de evidência: **C** = conferido no repositório ou na API do GitHub nesta data; **D** = declarado em documento do projeto e não conferido na fonte; **[incerto]** = sem evidência.

| ID | Ativo | Onde | Origem e autoria | Regime / licença | Custódia | Evidência | Lacuna |
|---|---|---|---|---|---|---|---|
| A01 | Código do produto: front-end, migrações, Edge Functions, scripts e testes | `apps/web/**` (1.454 arquivos; `supabase/` 482) | Commits de `Claude <noreply@anthropic.com>` (452) feitos em sessões da conta do titular, e commits do titular sob as identidades "Cardio AI" e "Guilherme Capel" (mesmo e-mail) | Software (Lei 9.609/1998). `apps/web/LICENSE`: proprietária, PF. `Cargo.toml`: `LicenseRef-Proprietary` | Repositório GitHub da conta pessoal `drguilhermecapel`, **público** | C | Proteção das partes geradas por IA sem contribuição humana criativa é [incerto] (Lei 9.610, art. 11: autor é pessoa física). Tipo de conta Claude (pessoal ou organização) [incerto] |
| A02 | Shells nativos e identidade de distribuição | `apps/web/android`, `ios`, `src-tauri` | Mesmo de A01 | Como A01. `bundle.copyright` em nome da PF, `publisher` "WorkEasy", ID `br.com.workeasy` | GitHub | C | Divergência PF × marca × futura PJ (`lojas/desktop-e-assinatura.md`, item 12) [DECISÃO DO DONO] |
| A03 | Protótipos legados (FastAPI, Expo, portal B2G) | `services/api`, `apps/mobile`, `apps/web-prefeitura` | Commit inicial `97e8dd5` (20/10/2026, "Cardio AI"). Origem no Google AI Studio sugerida pela tag pendente `arquivo/prototipo-ai-studio` [incerto] | **Sem arquivo de licença**: todos os direitos reservados por padrão. Usa `google-genai` (Apache-2.0) | GitHub | C (commit) · [incerto] (ferramenta de origem) | Termos do AI Studio/Gemini aceitos na época não conferidos |
| A04 | Catálogo de 44 áreas, 1.710 ocupações e políticas | `apps/web/catalog/*.json`, `prose.mjs` | Commit `adcd01d` (Claude, 22/10/2026) e revisões posteriores | Compilação protegível pela seleção e organização (Lei 9.610, art. 7º, XIII). Leis, resoluções e atos oficiais citados não são protegidos (art. 8º, IV) | GitHub público | C | Por estar público, o valor como segredo de negócio está comprometido (DD07) |
| A05 | Documentação jurídica, operacional, pesquisa e modelo financeiro | `apps/web/docs/**`, `docs/`, `09-modelo-financeiro.xlsx` | Titular e sessões de IA | Obra do titular. Contém citações curtas de terceiros (art. 46, III) e links | GitHub público | C | Material interno exposto publicamente; inclui perguntas jurídicas e decisões de negócio |
| A06 | Marca "WorkEasy", logotipo e ícones | `apps/web/assets/*`, `public/icons`, splash e mipmaps | Logo SVG adicionado no commit `e2add85` (Claude). PNGs derivados | Marca: propriedade só pelo registro (Lei 9.279/1996, art. 129). **Busca no INPI não feita** (`pesquisa/fase0/02`). Existe a WORKEASY SOFTWARE, LLC (EUA) e há apps com nome parecido na App Store | — | C (arquivos) · D (anterioridade) | Sem pedido de registro e sem busca; risco provisório médio |
| A07 | Domínio `workeasy.com.br` e remetente `avisos@` | Configuração de build e Auth | **Registrado em 19/05/2020**, antes do projeto (RDAP, `pesquisa/fase0/03`) | Titular do registro **não confirmado** | [incerto] | D | Se o titular não for o dono, domínio, e-mail e app links mudam |
| A08 | Extrato OpenStreetMap e derivados | `maps/saude.osm.bz2`, `public/maps/saude.pmtiles`, tabela `private.ride_places_osm` | © Colaboradores do OpenStreetMap. Recorte de 27/11/2026 (commit `4bffb6f`) | **ODbL 1.0.** Atribuição já exibida em `LocalRideMap.tsx:126`. Base derivada em uso público precisa ser oferecida sob ODbL (cláusulas 4.4 e 4.6) [conferir texto] | Repositório e banco local | C | Não é ativo exclusivo; não pode ser cedido como próprio |
| A09 | Lista de 96 bairros e zonas | `apps/web/data/neighborhoods.json` | Fonte não registrada | Nomes e zonas são fatos, sem proteção autoral relevante | GitHub | C | Registrar a fonte |
| A10 | Dados pessoais de produção (contas, pedidos, documentos, Cuidado com dados de saúde, corridas, pagamentos, consentimentos) | Supabase de produção | Titulares dos dados | LGPD. Controlador formal não identificado: os termos publicados não trazem razão social nem CNPJ | Conta Supabase [titular da conta: incerto] | D | Sem controlador formal, nenhuma finalidade nova é sustentável |
| A11 | Conteúdo de usuários e profissionais (pedidos, perfis, avaliações) | Banco de produção | Autores: usuários e profissionais | Licença limitada à operação do serviço (minuta `01-termos-de-uso.md`, 12.2 e 12.3). **Não cobre treinamento nem avaliação de IA** | Supabase | D | — |
| A12 | Entradas e saídas dos assistentes de IA (`request-assist`, `quote-assist`, resumo do Cuidado) | Edge Functions; eventos com expurgo de 1 dia (DD38) | Geradas por modelo da Anthropic, a pedido do usuário | Termos comerciais da Anthropic: saídas atribuídas ao cliente; retenção padrão de até 30 dias; sem treinamento por padrão (`arquitetura/ia-no-servidor.md`, seção 12) [conferir contrato vigente] | Workspace Anthropic [titular: incerto] | D | As saídas contêm dados pessoais da entrada |
| A13 | Modelos e pesos | — | **Nenhum peso próprio.** Nenhum `.onnx`, `.pt`, `.safetensors`, `.gguf` ou similar foi encontrado entre os arquivos versionados. Modelos de terceiros são usados só por API (Claude; Gemini no protótipo) | Os direitos são do fornecedor. O uso segue os termos e as políticas de uso dele | Fornecedor | C | Não declarar "modelo próprio" em material comercial |
| A14 | Conjuntos de avaliação e fixtures | `scripts/occupation-search-validation.ts`, `scripts/fixtures`, `test/**` | Titular e sessões de IA, com dados **sintéticos** (O20, IA-03.1) | Obra do titular | GitHub | C (declaração de sintético: D) | Antes de publicar, varrer em busca de dado real |
| A15 | Dependências de terceiros | `package-lock.json` (724 pacotes), `Cargo.lock` (407 crates), Deno `npm:`, `services/api/requirements.txt` | Terceiros | **npm:** MIT 600, ISC 32, Apache-2.0 25 e outras permissivas. MPL-2.0 (`lightningcss`) e CC-BY-4.0 (`caniuse-lite`) só em desenvolvimento. **Rust** (inventário da release v0.1.1): permissivas, **MPL-2.0 em 5 crates distribuídos no binário** (`cssparser`, `cssparser-macros`, `selectors`, `dtoa-short`, `option-ext`), Unicode-3.0 em 18, `r-efi` com escolha MIT. **Deno:** `@supabase/supabase-js`, `@anthropic-ai/sdk` (MIT). **Python** (protótipo): Apache-2.0, MIT e BSD | Registros públicos | C | Avisos de terceiros não são empacotados nos binários (SBOM CycloneDX e JSON Rust só ficam na release) |
| A16 | Contas e infraestrutura | GitHub, Supabase, Cloudflare, Anthropic, Asaas, Sentry, Linear, Apple e Google | — | Contratos de adesão de cada fornecedor, aceitos pelo titular da conta | GitHub: conta **pessoal** `drguilhermecapel` (C). Demais: [incerto] | C/D | Transferência para a PJ exige o procedimento de cada fornecedor |
| A17 | Histórico Git e metadados de autoria | `.git` | — | Prova de autoria e de data | GitHub | C | Commits de IA são atribuídos a `noreply@anthropic.com` |
| A18 | Derivados distribuídos | Release `v0.1.1` (prerelease pública: AppImage, deb, dmg, exe, msi, tar web, SBOM e licenças Rust); PWA no domínio; tiles | Builds de A01, A02, A06, A08 e A15 | Herdam todos os regimes acima | GitHub Releases e Cloudflare | C | Binários públicos com copyright da PF e sem avisos de terceiros embutidos |

**Colaboradores.** A API do GitHub lista só `claude` (452), `drguilhermecapel` (295) e `dependabot[bot]` (8). Os 100 PRs têm como autores `drguilhermecapel` (99) e `dependabot[bot]` (1). **Nenhum colaborador humano terceiro foi identificado.** Os commits do Dependabot são atualizações de versão, sem contribuição criativa. A identidade "Cardio AI" usa o mesmo e-mail do titular, e a declaração I-3 confirma que nenhum terceiro a operou.

## 3. Cadeia de titularidade

### 3.1 Pessoa física → ativos

| Evidência | O que prova | O que **não** prova |
|---|---|---|
| Conta GitHub pessoal dona do repositório | Custódia e controle de acesso | Titularidade perante terceiros nem originalidade |
| Commits e PRs da conta | Autoria e data de cada alteração | Que o autor humano tenha contribuído de forma criativa em cada linha gerada por IA |
| `apps/web/LICENSE` e `bundle.copyright` | Reivindicação pública de titularidade | Cessão, licença ou cobertura de dados, dependências e mapas |
| Termos da Anthropic (Claude Code) | Fornecedor sem reivindicação sobre as saídas, atribuídas ao cliente, "se houver" | Quem é o cliente (pessoa ou organização); existência de proteção autoral |

**Ação:** confirmar por qual conta Claude as sessões rodaram e se ela pertence à pessoa física ou a uma organização. Se pertencer a uma organização ligada a uma empresa, essa empresa entra na cadeia e precisa de instrumento próprio [incerto].

### 3.2 Ferramentas de IA

Pela Lei 9.610, art. 11, só pessoa física é autora. Claude, Gemini e Dependabot não são autores nem cedentes. A proteção do WorkEasy depende (a) da contribuição humana de direção, seleção, revisão e organização, (b) da compilação (catálogo e documentação) e (c) de confidencialidade, que hoje está **comprometida pelo repositório público**. Isso é [CONDICIONAL: depende de parecer], porque não há jurisprudência brasileira consolidada sobre obra gerada por IA.

### 3.3 Pulso Vital Clínica Médica LTDA

- **Sem participação documentada:** nenhum commit, conta, recurso, dado ou pessoa da clínica aparece no repositório.
- **Risco residual:** se equipamento, funcionário, verba ou dado da clínica tiver sido usado, ela poderia reivindicar direitos (Lei 9.609, art. 4º, § 2º, a contrario).
- **Tratamento:** a minuta I-2 traz uma declaração da clínica, assinada pelo(s) administrador(es) com os poderes do contrato social. Se o próprio Guilherme assinar pelos dois lados, há risco de contrato consigo mesmo (Código Civil, art. 117), e por isso a minuta prevê anuência dos demais sócios, se houver.
- **Pacientes da clínica:** ficam excluídos de qualquer uso pelo WorkEasy (Código de Ética Médica, art. 73; LGPD, art. 6º, I, e art. 11).

### 3.4 Pessoa jurídica de tecnologia (a constituir)

Antes de a PJ operar, assinar com lojas, PSP ou fornecedores, ou negociar OEM, é preciso: (1) constituí-la; (2) assinar I-1 (cessão) ou I-1b (licença exclusiva transitória); (3) transferir ou recriar as contas de A16 em nome dela; (4) definir o controlador dos dados de A10 e comunicar a mudança aos titulares, se houver dados reais [CONDICIONAL: depende de parecer]; (5) atualizar `LICENSE`, `bundle.copyright`, termos e política com razão social e CNPJ.

### 3.5 Por que não há transferência automática

A cessão de direitos autorais exige forma escrita, presume-se onerosa e se interpreta restritivamente: só alcança as modalidades previstas (Lei 9.610, arts. 4º, 49 e 50). Ser sócio ou administrador não transfere obra pessoal para a sociedade. Se os direitos forem conferidos ao capital, os sócios respondem solidariamente pela exata estimação do valor por cinco anos (Código Civil, art. 1.055, § 1º), o que exige laudo ou critério de avaliação definido com o contador.

## 4. Avaliação por operação

| Operação | Definição usada | Regra geral |
|---|---|---|
| **P · Pesquisa** | Uso interno para desenvolver, depurar e analisar | Permitida ao titular sobre ativos próprios, a A08, A09 e A15 conforme as licenças. Em A10 e A11, só nas finalidades já registradas no RoPA (`07`) |
| **T · Treinamento** | Ajuste ou treinamento de modelo com o ativo como dado | **Bloqueado para A10, A11 e A12**: falta base legal, consentimento e licença (12.2 cobre só a operação do serviço). Permitido sobre ativos próprios sem dado pessoal, respeitados os termos do fornecedor do modelo |
| **A · Avaliação** | Testes, benchmark e homologação | Permitida com dados sintéticos (A14). Com dado real, só métrica agregada e anonimizada, aprovada por Privacidade (O08) |
| **R · Redistribuição** | Entregar cópia (binário, código, extrato) a terceiro | Binários do próprio app: condicionada a avisos de terceiros (MIT/Apache/BSD/Unicode) e à indicação da fonte dos arquivos MPL-2.0 (cl. 3.2). Código-fonte a terceiro: só com NDA e licença escrita |
| **Pub · Publicação** | Tornar acessível ao público (repositório, site, lojas, artigo) | O repositório público já concede aos usuários do GitHub visualizar e fazer fork dentro do GitHub (Termos do GitHub, D.5), mas não concede licença de uso. Lojas: bloqueadas até alinhar titular, marca e PJ |
| **Ac · Acesso** | Terceiro vê sem receber cópia (advogado, contador, auditor, investidor) | Com sigilo profissional ou NDA (I-5), acesso mínimo e registro de quem acessou |
| **O · OEM** | Embarcar, licenciar ou rebatizar o WorkEasy para outro operador | **Bloqueada** até haver PJ, I-1, busca INPI, domínio confirmado, inventário de terceiros nos binários e contrato específico revisado (seção 7) |

A matriz completa, com 18 ativos × 7 operações e o instrumento ou condição de cada célula, está em [`17-matriz-de-permissoes.csv`](17-matriz-de-permissoes.csv).

### Matriz resumida

✅ permitido com a base indicada no CSV · ⚠️ condicionado · ⛔ bloqueado até o instrumento indicado · ✖ excluído (não há direito a exercer) · — não se aplica

| Ativo | P | T | A | R | Pub | Ac | O |
|---|---|---|---|---|---|---|---|
| A01 Código do produto | ✅ | ⚠️ | ✅ | ⚠️ | ⚠️ | ⚠️ | ⛔ |
| A02 Shells e identidade | ✅ | — | ✅ | ⛔ | ⛔ | ⚠️ | ⛔ |
| A03 Protótipos legados | ✅ | — | ✅ | ⛔ | ⚠️ | ⚠️ | ✖ |
| A04 Catálogo | ✅ | ⚠️ | ✅ | ⚠️ | ⚠️ | ⚠️ | ⛔ |
| A05 Documentação interna | ✅ | ⛔ | — | ⛔ | ⛔ | ⚠️ | ✖ |
| A06 Marca e logo | ✅ | — | — | ⛔ | ⚠️ | ✅ | ⛔ |
| A07 Domínio | ⚠️ | — | — | — | ⛔ | — | ⛔ |
| A08 OSM (ODbL) | ✅ | ⚠️ | ✅ | ⚠️ | ⚠️ | ✅ | ⚠️ |
| A09 Bairros | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| A10 Dados pessoais | ⚠️ | ⛔ | ⚠️ | ✖ | ✖ | ⚠️ | ✖ |
| A11 Conteúdo de usuários | ⚠️ | ⛔ | ⛔ | ✖ | ⚠️ | ⚠️ | ✖ |
| A12 Entradas e saídas de IA | ⚠️ | ⛔ | ⚠️ | ⚠️ | ⛔ | ⚠️ | ⛔ |
| A13 Modelos e pesos | ✖ | ✖ | ⚠️ | ✖ | ✖ | ✖ | ✖ |
| A14 Avaliação sintética | ✅ | ✅ | ✅ | ⚠️ | ⚠️ | ✅ | ⚠️ |
| A15 Dependências | ✅ | — | ✅ | ⚠️ | ⚠️ | ✅ | ⚠️ |
| A16 Contas | ⚠️ | — | — | ✖ | ✖ | ⚠️ | ✖ |
| A17 Histórico Git | ✅ | ⚠️ | — | ⚠️ | ⚠️ | ✅ | ⛔ |
| A18 Derivados distribuídos | ✅ | — | ✅ | ⚠️ | ⚠️ | ✅ | ⛔ |

As células ✅ valem para a **pessoa física titular**. Para a PJ, a Pulso Vital ou qualquer terceiro, toda célula ✅ ou ⚠️ de A01 a A07, A14, A17 e A18 passa a ⛔ até I-1 (portão G0).

## 5. Condições operacionais por setor

| Setor | Pode | Não pode | Gatilho para mudar |
|---|---|---|---|
| **Engenharia** | Desenvolver e testar; usar dependências com licenças permissivas | Adicionar dependência GPL, AGPL, SSPL ou sem licença ao bundle distribuído sem revisão do setor R. Copiar código de terceiros sem registrar origem e licença | Nova dependência copyleft ou sem licença: abrir item para R antes do merge |
| **Release e Plataforma** | Gerar SBOM e o JSON de licenças Rust, como já faz | Publicar binário em loja ou nova release pública enquanto `bundle.copyright` e o titular não forem alinhados. Distribuir binário sem arquivo de avisos de terceiros embutido ou ao lado | Incluir `THIRD-PARTY-NOTICES` (npm + Rust, com fonte dos arquivos MPL-2.0) no pacote; I-1 assinado |
| **Dados e IA** | Avaliar com dados sintéticos; usar a API da Anthropic nas finalidades consentidas (`ai_assist`) | Treinar, ajustar ou avaliar modelo com A10, A11 ou A12 reais. Exportar prompts ou respostas reais para conjuntos de teste. Declarar "modelo próprio" | Nova base legal, aviso e consentimento aprovados por Privacidade e advogado; contrato com o fornecedor revisado |
| **Mapas** | Usar o extrato OSM com atribuição visível | Remover a atribuição. Misturar o OSM com base proprietária e fechar o resultado. Ampliar a região sem conferir os direitos da fonte | Base derivada em uso público: publicá-la sob ODbL |
| **Produto e Marketing** | Usar "WorkEasy" no app atual com a ressalva de marca não registrada | Investir em mídia paga, enviar às lojas ou registrar perfis com a marca antes da busca no INPI. Usar a Pulso Vital, os pacientes ou a imagem da clínica | Busca INPI concluída e pedido depositado |
| **Operações** | Operar a coorte fechada já autorizada | Abrir a operação a novos usuários em nome de empresa sem razão social e CNPJ nos termos | Termos publicados com o controlador identificado |
| **Comercial e BD** | Conversas exploratórias sob NDA (I-5), sem entrega de código | Assinar term sheet, demo com código, white-label, OEM ou exclusividade | Seção 7 concluída para a contraparte concreta |
| **Privacidade** | Manter o RoPA e o RIPD | Aprovar nova finalidade sem controlador formal | PJ constituída e controladora definida |

## 6. Achados que exigem ação do dono

| # | Achado | Risco | Ação [DECISÃO DO DONO] |
|---|---|---|---|
| R1 | Repositório público contendo o catálogo, as decisões e os documentos jurídicos (DD07 pendente) | Perda de confidencialidade; cópia fácil fora do GitHub | Tornar privado e decidir o que permanece público |
| R2 | PWA e prerelease `v0.1.1` públicas sem operador identificado nos termos | Responsabilidade recai na pessoa física; CDC e LGPD sem controlador formal | Manter a exposição fechada até a PJ, ou publicar os termos com a identificação da PF como operadora, com orientação do advogado |
| R3 | Domínio registrado em 2020, titular não confirmado | Perda do domínio, do e-mail e dos app links | Consultar o titular no Registro.br e anexar a prova ao I-1 |
| R4 | Marca sem busca no INPI; homônimo nos EUA e apps parecidos | Oposição ou rebranding depois do investimento | Busca e pedido nas classes 9, 42 e, se cabível, 35 |
| R5 | Binários distribuídos sem avisos de terceiros embutidos | Descumprimento de MIT, Apache, BSD, Unicode e MPL-2.0 (cl. 3.2) | Gerar e empacotar o arquivo de avisos |
| R6 | Protótipos sem licença e de origem não confirmada (AI Studio) | Baixo, pois não são distribuídos | Arquivar com a tag `arquivo/prototipo-ai-studio` e remover da `main` quando decidido |
| R7 | Conta Claude e workspace Anthropic de titular não confirmado | Cadeia de saídas de IA incompleta | Registrar a conta, a organização e os termos aceitos no anexo do I-3 |

## 7. Revisão competente: estado e pedido

**Estado em 03/12/2026: não obtida.** O setor R não tem como contratar nem substituir advogado. **Nenhuma transação ou cooperação concreta de OEM, licenciamento ou cessão foi identificada no repositório.** As cooperações concretas existentes são de fornecedor (Anthropic, Supabase, Asaas, Cloudflare) e as minutas de rede direta (`14-minutas-rede-direta.md`: CMUV, PSP e seguradora), que não envolvem propriedade intelectual do WorkEasy.

Até haver parecer, **toda célula ⛔ continua bloqueada** e toda célula ⚠️ segue só a condição escrita no CSV.

**Pedido ao advogado de propriedade intelectual e societário (copiar e enviar):**

1. Validar a cadeia da seção 3 e dizer se a declaração I-3 e os termos do fornecedor de IA bastam como prova de titularidade da PF para fins de cessão e de due diligence.
2. Escolher entre cessão total (I-1), licença exclusiva transitória (I-1b) ou conferência ao capital (art. 1.055), com tributação a definir com o contador.
3. Revisar a declaração da Pulso Vital (I-2): poderes, contrato consigo mesmo (CC, art. 117) e anuência de sócios.
4. Confirmar o tratamento de partes geradas por IA na proteção do software e o efeito da publicação no GitHub sobre o segredo de negócio.
5. ODbL: confirmar se `private.ride_places_osm` e os tiles caracterizam base derivada em uso público e o que precisa ser oferecido.
6. LGPD: troca de controlador da PF para a PJ, se houver dados reais, e comunicação aos titulares.
7. Antes de qualquer OEM: revisar o term sheet concreto contra o checklist I-7.

## 8. Fora do escopo

O projeto **CardioAI** (`drguilhermecapel/cardio.ai`) não está acessível nesta sessão e não foi inventariado. Este documento não cobre seus dados de ECG (PTB-XL, MIT-BIH e outros, cada um com licença própria), pesos treinados nem uso clínico pretendido. Os mesmos instrumentos servem de modelo, mas a matriz daquele projeto precisa de inventário próprio, com atenção às licenças por base de dados (algumas exigem atribuição, outras proíbem uso comercial ou redistribuição) e ao enquadramento como SaMD.

## Método

- Arquivos e licenças: `git ls-files`, `package-lock.json` (campo `license`), JSON de licenças Rust da release `v0.1.1` e `requirements.txt`.
- Autoria: histórico completo (`git fetch --unshallow`), trailers `Co-authored-by` e API de colaboradores e PRs do GitHub.
- Documentos lidos: `DECISOES.md` (seções 8 e D16), `00-pacote-para-advogado.md` (trecho), `01-termos-de-uso.md` (seção 12), `pesquisa/fase0/01`, `02` e `03` (trechos), `lojas/*` (trechos), `maps/README.md`, `operacao/20-roadmap-ia.md` e `arquitetura/ia-no-servidor.md` (seção 12).
- Não conferido: texto vigente dos termos da Anthropic, do Google AI Studio e do GitHub; texto integral da ODbL; titular do domínio; tipo de conta Claude; contrato social da Pulso Vital.
