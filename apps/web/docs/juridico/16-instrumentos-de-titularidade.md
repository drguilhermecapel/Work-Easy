# J16 · Instrumentos de titularidade e acesso: minutas

> **Minutas para revisão de advogado. Não assinar sem essa revisão.** Os campos entre colchetes devem ser preenchidos com documentos reais (contrato social, cartão CNPJ, documento de identidade). Nenhum dado foi presumido. Estas minutas não substituem assinaturas legítimas. Cada instrumento só produz efeito quando assinado por quem tem poder para isso, na forma indicada.

Versão 1 · 03/12/2026 · Base: [J15 · Rastreabilidade](15-rastreabilidade-de-ativos-e-uso-pretendido.md) · Âncora do inventário: commit `8cf0d5475a38a2b9ebf15ee4bbb3c9528e6b9efa`

## Ordem de assinatura

| Ordem | Instrumento | Quem assina | Pré-requisito | Desbloqueia |
|---|---|---|---|---|
| 1 | **I-3** Declaração de autoria e uso de IA | Guilherme (PF) | Conta Claude e termos identificados | Prova da cadeia para I-1 e due diligence |
| 2 | **I-2** Declaração e quitação da Pulso Vital | Administrador(es) da Pulso Vital, conforme contrato social, com anuência dos demais sócios, se houver | Contrato social atualizado | Exclusão do risco de reivindicação da clínica |
| 3 | **I-1** Cessão (ou **I-1b** licença exclusiva) PF → PJ | Guilherme (cedente) e PJ representada por seu administrador | PJ constituída; I-2 e I-3 assinados; anexo técnico gerado | Portão G0: operações da PJ |
| 4 | **I-6** Transferência de contas e domínio | Titular de cada conta e PJ | I-1; titular do domínio confirmado | Custódia da PJ |
| 5 | **I-4** Termo de contribuição | Cada novo colaborador humano | Antes do primeiro commit | Novas contribuições |
| 6 | **I-5** Acordo de confidencialidade | PJ (ou PF, antes dela) e o terceiro | — | Operação Ac |
| 7 | **I-7** Checklist de OEM | Setor R, depois advogado | I-1, marca, domínio e avisos de terceiros | Negociação de term sheet |

---

## I-1 · Instrumento particular de cessão de direitos patrimoniais sobre software e obras associadas

**CEDENTE:** GUILHERME CAPEL PASQUA, brasileiro, [estado civil e, se casado, regime de bens], médico, CPF [___], residente em [___], agindo em nome próprio.

**CESSIONÁRIA:** [RAZÃO SOCIAL], [tipo societário], CNPJ [___], sede em [___], representada por [nome], [cargo], com poderes conferidos pela cláusula [__] do [contrato social / ato constitutivo] registrado na JUCESP sob o NIRE [___].

> *Poderes.* Se o cedente também for o administrador da cessionária, o advogado deve confirmar se o ato constitutivo autoriza o negócio ou se é necessária deliberação dos sócios (Código Civil, art. 117). Se o cedente for casado em regime de comunhão, avaliar a anuência do cônjuge [CONDICIONAL: depende de parecer].

**Cláusula 1 · Objeto.** O CEDENTE cede e transfere à CESSIONÁRIA, em caráter total, definitivo, irrevogável e exclusivo, todos os direitos patrimoniais de autor que detenha sobre os ativos listados no **Anexo A**, identificados pelo commit `[SHA]` e pela árvore `[hash]` do repositório `drguilhermecapel/Work-Easy`, a saber:
  - (a) programa de computador e sua documentação técnica (A01, A02, A03);
  - (b) compilação do catálogo de ocupações e políticas (A04);
  - (c) documentação operacional, jurídica e de pesquisa (A05);
  - (d) logotipo, ícones e demais elementos de identidade visual (A06), sem prejuízo da Cláusula 4;
  - (e) conjuntos de avaliação sintéticos e fixtures (A14);
  - (f) versões e obras derivadas produzidas pelo CEDENTE até a data de assinatura sobre os mesmos ativos.

**Cláusula 2 · Modalidades.** A cessão abrange, em qualquer território e por todo o prazo de proteção, reprodução, modificação, adaptação, tradução, integração em outros sistemas, distribuição em qualquer meio (lojas, download, SaaS e rede), comunicação ao público, licenciamento a terceiros (inclusive OEM e marca branca), sublicenciamento, cessão a terceiros, registro no INPI e uso dos ativos como dados de teste e avaliação. Como a interpretação é restritiva (Lei 9.610/1998, arts. 4º e 49, VI), modalidade não listada não se presume cedida.

**Cláusula 3 · Exclusões expressas.** Não se incluem na cessão, e o CEDENTE não declara titularidade sobre:
  - (a) componentes de terceiros e suas licenças (Anexo B: npm, crates Rust, pacotes Deno e Python), que continuam regidos por elas;
  - (b) dados do OpenStreetMap e bases derivadas (A08), regidos pela ODbL 1.0;
  - (c) modelos, pesos e serviços de IA de terceiros (A13);
  - (d) dados pessoais e conteúdo de usuários e profissionais (A10 e A11), cujo tratamento segue a LGPD e os termos aceitos pelos titulares;
  - (e) qualquer ativo, dado, paciente, marca ou informação da Pulso Vital Clínica Médica LTDA;
  - (f) projetos pessoais do CEDENTE não listados no Anexo A, em especial o projeto CardioAI e repositórios correlatos;
  - (g) direitos morais, que são inalienáveis, observado o regime limitado do art. 2º, § 1º, da Lei 9.609/1998.

**Cláusula 4 · Marca e domínio.** A marca "WorkEasy" não está registrada. O CEDENTE cede à CESSIONÁRIA o direito de depositar o pedido em nome próprio e se compromete a não depositá-lo em nome pessoal. A transferência do domínio `workeasy.com.br` segue o I-6 e depende da confirmação de que o CEDENTE é seu titular.

**Cláusula 5 · Contraprestação.** [Escolher com advogado e contador: (i) preço de R$ [___], pago em [___]; ou (ii) conferência ao capital social no valor de R$ [___], com critério de avaliação descrito no Anexo C (Código Civil, art. 1.055, § 1º)]. A cessão presume-se onerosa (Lei 9.610, art. 50).

**Cláusula 6 · Declarações do CEDENTE.** O CEDENTE declara, sob as penas da lei, que: (a) é o único autor humano dos ativos do Anexo A ou o único cliente das ferramentas de IA usadas para produzi-los (I-3); (b) não usou recursos, empregados, dados ou instalações da Pulso Vital nem de terceiros (I-2); (c) não concedeu licença, ônus ou opção a terceiros sobre os ativos, exceto a licença decorrente dos Termos do GitHub para repositório público; (d) não conhece reivindicação de terceiros.

**Cláusula 7 · Limites das declarações.** As partes reconhecem que partes dos ativos foram geradas com assistência de IA e que a extensão da proteção autoral sobre elas não é certa. O CEDENTE não garante proteção além da que a lei efetivamente confere.

**Cláusula 8 · Cooperação.** O CEDENTE assinará os documentos necessários ao registro do programa no INPI (Lei 9.609, art. 3º), às transferências do I-6 e à defesa dos direitos cedidos.

**Cláusula 9 · Foro.** [Comarca de São Paulo/SP].

Local e data: [___]

_____________________________ CEDENTE
_____________________________ CESSIONÁRIA, por [nome e cargo]
Testemunhas: 1. [nome, CPF] 2. [nome, CPF]

**Anexo A** · Inventário técnico: lista de arquivos (`git ls-files`) no commit indicado, com hash SHA-256 do arquivo de lista, e a tabela A01–A18 de J15.
**Anexo B** · Avisos de terceiros: SBOM CycloneDX (`WorkEasy-web.cdx.json`), `WorkEasy-rust-licenses.json` e lista de licenças npm.
**Anexo C** · Critério de avaliação (só na conferência ao capital).

### I-1b · Variante: licença exclusiva transitória

Use esta variante se a cessão definitiva precisar esperar uma avaliação ou uma decisão tributária. Mantém as partes e as Cláusulas 1, 3, 6 e 7 de I-1, com estas mudanças:
- **Natureza:** licença exclusiva, onerosa e sublicenciável para os fins da operação do WorkEasy, pelo prazo de [__] meses, com território [Brasil / mundial]. Na falta de prazo escrito, a lei limita a cinco anos (Lei 9.610, art. 49, III).
- **Opção de compra:** a CESSIONÁRIA pode exigir a cessão definitiva nos termos de I-1, pelo preço ou critério [___].
- **Sublicença OEM:** vedada sem anuência escrita do licenciante, caso a caso.

---

## I-2 · Declaração de inexistência de direitos e quitação · Pulso Vital Clínica Médica LTDA

**DECLARANTE:** PULSO VITAL CLÍNICA MÉDICA LTDA, CNPJ [___], sede em [___], representada por [nome(s)], [administrador(es)], com poderes da cláusula [__] do contrato social.

**ANUENTE(S):** [demais sócios, se houver, com qualificação].

**BENEFICIÁRIOS:** Guilherme Capel Pasqua (CPF [___]) e [RAZÃO SOCIAL da PJ de tecnologia], CNPJ [___], quando constituída.

**1. Declaração.** A DECLARANTE declara que:
  - (a) não encomendou, custeou, contratou nem dirigiu o desenvolvimento do software, do catálogo, da documentação ou da marca "WorkEasy";
  - (b) nenhum empregado, prestador, equipamento, conta, verba ou instalação dela foi usado nesse desenvolvimento [**confirmar fato a fato antes de assinar; se houve uso, descrever aqui e negociar cessão específica**];
  - (c) nenhum dado de paciente, prontuário, cadastro, contato ou informação obtida na atividade médica dela foi fornecido ao WorkEasy, nem será.

**2. Quitação e renúncia.** Em consequência, a DECLARANTE reconhece que não tem, e renuncia a qualquer pretensão sobre, direitos patrimoniais relativos aos ativos do Anexo A de I-1, inclusive com base no art. 4º da Lei 9.609/1998.

**3. Exclusões.** Esta declaração não transfere nenhum ativo da DECLARANTE: marca, nome empresarial, dados, pacientes, contratos e credenciamentos dela permanecem dela e ficam excluídos de qualquer uso pelo WorkEasy.

**4. Separação.** As partes manterão marcas, contas, contatos, bases de dados e comunicações separados (`DECISOES.md`, seção 8, item 3; `operacao/02`, 12.9).

> *Poderes.* Se Guilherme for administrador da Pulso Vital e beneficiário ao mesmo tempo, o advogado deve avaliar o art. 117 do Código Civil e colher a anuência dos demais sócios. Se ele for sócio único, deve avaliar a eficácia da declaração perante credores da clínica [CONDICIONAL: depende de parecer].

Local e data: [___] · Assinaturas: DECLARANTE e ANUENTE(S).

---

## I-3 · Declaração de autoria, de identidades e de uso de ferramentas de IA

**DECLARANTE:** Guilherme Capel Pasqua, CPF [___].

Declaro, para fins de prova da cadeia de titularidade do WorkEasy, que:

1. **Identidades.** As identidades Git "Cardio AI" e "Guilherme Capel", com o e-mail [e-mail da conta], e a conta GitHub `drguilhermecapel` são operadas exclusivamente por mim. Nenhum terceiro fez commits por elas.
2. **Ferramentas de IA.** Os commits de `Claude <noreply@anthropic.com>` resultaram de sessões do Claude Code que conduzi pela conta [identificar: conta pessoal / organização "___" de titularidade de ___], sob os termos [Consumer / Commercial] da Anthropic na versão aceita em [data]. O protótipo do commit `97e8dd5` [foi / não foi] gerado com o Google AI Studio, sob os termos [___]. As atualizações do `dependabot[bot]` são automáticas.
3. **Direção humana.** Defini requisitos, revisei, selecionei, aceitei ou recusei e integrei as contribuições geradas, conforme registrado nos PRs e no histórico.
4. **Terceiros.** Não incorporei código, texto, imagem ou dado de terceiros fora do inventariado em J15 (A08, A09 e A15).
5. **Pulso Vital.** Não usei recursos, pessoas ou dados da Pulso Vital (ver I-2).

**Anexo:** captura da página da conta Claude com plano e organização; versão dos termos; lista de PRs.

Local e data · Assinatura.

---

## I-4 · Termo de contribuição (colaboradores futuros)

Obrigatório antes do primeiro commit, PR, desenho ou texto de qualquer pessoa que não seja o titular, seja empregado, prestador, estagiário, sócio ou voluntário.

- **Partes:** [Colaborador], CPF ou CNPJ [___]; e [PJ] ou, antes dela, Guilherme Capel Pasqua.
- **Objeto:** cessão total dos direitos patrimoniais sobre toda contribuição entregue ao projeto WorkEasy, nas modalidades da Cláusula 2 de I-1.
- **Contraprestação:** [incluída na remuneração do contrato de prestação, nº ___] ou [R$ ___].
- **Declarações:** autoria própria; ferramentas de IA usadas, identificadas por nome e conta; ausência de código com licença incompatível (GPL, AGPL, SSPL ou sem licença) sem aviso prévio; ausência de segredo de antigo empregador.
- **Exclusões:** obras preexistentes do colaborador listadas em anexo, que ficam licenciadas de forma não exclusiva e gratuita apenas na medida em que forem incorporadas.
- **Confidencialidade:** como I-5.
- **Operação:** o setor R mantém a lista de termos assinados, e Engenharia não faz merge de PR de autor sem termo.

---

## I-5 · Acordo de confidencialidade (acesso sem cópia)

- **Partes:** [PJ ou PF titular] (divulgadora) e [terceiro] (receptora), cada uma representada por quem tem poderes.
- **Objeto:** informações do WorkEasy, como código, catálogo, documentação, métricas e roadmap, mostradas para a finalidade de [due diligence / parecer / avaliação de parceria com ___].
- **Exclusões:** informação pública sem culpa da receptora, já conhecida dela ou desenvolvida de forma independente. **Dados pessoais de usuários nunca são compartilhados por este acordo.**
- **Obrigações:** uso só para a finalidade; acesso por leitura em ambiente controlado; proibição de copiar, treinar modelos, fazer engenharia reversa ou contratar desenvolvimento concorrente com base no material; devolução ou destruição em [__] dias.
- **Prazo:** [3–5] anos após o fim das conversas.
- **Observação:** advogado e contador já estão sujeitos a sigilo profissional. O acordo é dispensável para eles, mas o registro de acesso é mantido.

---

## I-6 · Transferência de contas, domínio e custódia

Executar depois de I-1. Cada fornecedor tem procedimento próprio [conferir na data]:

| Ativo | Ação | Evidência a guardar |
|---|---|---|
| Domínio `workeasy.com.br` | Confirmar o titular atual no Registro.br. Se for a PF, transferir para o CNPJ | Comprovante de titularidade antes e depois |
| Repositório GitHub | Criar organização da PJ e transferir o repositório (redirecionamentos são mantidos) | Registro de auditoria da transferência |
| Supabase, Cloudflare, Sentry, Linear | Transferir o projeto para organização da PJ ou recriá-lo com o faturamento no CNPJ | Faturas e membros |
| Anthropic | Workspace e contrato comercial em nome da PJ, com retenção e uso de dados revisados | Contrato e configuração |
| Asaas, Apple, Google Play, Meta | Contas novas em nome do CNPJ (as lojas exigem organização para este app) | Aprovação de cada conta |
| Segredos | Rotacionar todas as chaves após a transferência (DD06) | Registro de rotação |

---

## I-7 · Checklist mínimo para qualquer integração OEM ou licença a terceiro

Nenhuma negociação passa de conversa exploratória sem todos os itens:

1. I-1 assinado; titular da marca e do domínio definidos; busca INPI concluída.
2. Escopo da licença: módulos, ambiente (SaaS ou on-premise), território, prazo, exclusividade, marca branca, sublicença.
3. **Não incluir**: dados pessoais de usuários (A10 e A11), pesos próprios (não existem, A13) nem chaves de fornecedores de IA. O parceiro contrata o próprio provedor de modelo ou o WorkEasy opera como serviço.
4. Dados: papéis LGPD (controlador, operador ou controladores conjuntos), DPA, transferência internacional (art. 33), incidente e exclusão.
5. Terceiros: avisos e SBOM entregues; obrigações da ODbL repassadas se houver mapas; fonte dos arquivos MPL-2.0 indicada.
6. Regulatório: quais ocupações e modalidades o parceiro vai ativar (conselhos profissionais, `MATRIZ_CONSELHOS.md`), pagamentos (PSP, Lei 12.865/2013) e mobilidade.
7. Garantias limitadas conforme a Cláusula 7 de I-1 (proteção incerta de partes geradas por IA); indenização por violação de terceiros com teto.
8. Revisão por advogado da contraparte concreta, com parecer arquivado e referência registrada na matriz (`17-matriz-de-permissoes.csv`, coluna `instrumento`).
