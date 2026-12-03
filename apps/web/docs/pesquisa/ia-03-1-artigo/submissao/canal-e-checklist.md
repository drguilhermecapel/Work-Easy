# Canal escolhido e checklist de depósito

## Escolha do canal

| Canal | Adequação à evidência | Barreiras atuais (consultadas em 03/12/2026) | Decisão |
|---|---|---|---|
| **Zenodo**, tipo Publicação → Relatório técnico (ou Preprint, se houver no formulário) | Aceita qualquer artefato de pesquisa e qualquer status. Não exige revisão por pares nem endorsement | Conta (ORCID, GitHub ou local) com e-mail confirmado; licença obrigatória para arquivos públicos; DOI gerado na publicação | **Canal principal** |
| arXiv cs.IR (cross-list cs.CL) | Possível, mas a moderação recusa "very short work" e trabalho sem pesquisa "original ou substantiva". Um relatório sintético de 122 consultas corre risco real de recusa | Desde 21/01/2026, endorsement pessoal para quem não tem e-mail institucional e artigo prévio na área; envio preferencial em fonte LaTeX (PDF gerado de LaTeX é recusado sem a fonte); resumo de até 1.920 caracteres em ASCII; licença irrevogável; após o anúncio, o artigo não pode ser removido | Alternativo, só depois de conseguir endorsement |
| Periódico ou workshop revisado (por exemplo, STIL/BRACIS, PROPOR) | Exigiria amostra operacional e anotação dupla para ser competitivo | Prazos e regras não consultados | Fora de escopo até existir amostra real |

Fontes: help.zenodo.org (create-new-upload, licenses, reserve-doi, manage-records, manage-files, manage-versions),
about.zenodo.org/policies, /terms e /ai-usage-notice (rev. 31/07/2026); info.arxiv.org/help (submit, endorsement, license,
moderation, prep, availability, withdraw, content-types) e blog.arxiv.org/2026/01/21. Páginas lidas em 03/12/2026.

## Regras do Zenodo que pesam na decisão

- Os metadados (título, autores, resumo) ficam **sempre públicos**, sob CC0, mesmo com arquivos restritos.
- O DOI é registrado ao publicar. É possível reservar um DOI no rascunho para citá-lo no PDF. O DOI reservado se perde se o rascunho for apagado.
- O titular pode apagar o registro em até **30 dias** após a publicação. Depois disso, só com justificativa, e fica uma lápide com a citação.
- Uma correção vira nova versão, com DOI próprio, ligada às anteriores.
- O limite é de 50 GB e 100 arquivos por registro (este pacote tem menos de 2 MB).

## Metadados prontos para o formulário

- **Tipo de recurso:** Publicação / Relatório técnico (ou Preprint)
- **Título:** Regras lexicais com abstenção para classificar pedidos de serviço em português: ganhos de desenvolvimento que não se sustentaram em conjuntos posteriores
- **Criadores:** Guilherme Capel Pasqua, afiliação e ORCID **[AUTOR]**
- **Data de publicação:** a data do depósito
- **Idioma:** Português (resumo também em inglês)
- **Descrição:** usar o Resumo e o Abstract do manuscrito, acrescentando: "Relatório técnico não revisado por pares. Dados exclusivamente sintéticos."
- **Palavras-chave:** classificação de intenção; busca lexical; abstenção; português brasileiro; avaliação offline; sobreajuste ao conjunto de desenvolvimento; marketplace de serviços
- **Licença:** CC BY 4.0 **[AUTOR]**
- **Notas:** declaração de uso de IA e de conflito de interesses (copiar de `declaracoes.md`)
- **Identificadores relacionados:** o repositório `github.com/drguilhermecapel/Work-Easy` é público (verificado em 03/12/2026), com licença proprietária. Citar pelo commit `8cf0d54` como "é suplementado por" **[AUTOR]**. Ser visível não autoriza reutilização.

## Arquivos do depósito

| Arquivo | Incluir? |
|---|---|
| `manuscrito.pdf` (gerado de `manuscrito.md`) | Sim |
| `suplemento/S1_resultados_por_consulta.csv` | Sim, com autorização dos slugs |
| `suplemento/S0_sha256_saidas_brutas.csv`, `S2_metodos_reprodutiveis.md` | Sim |
| `tabelas/*.csv`, `figuras/*.pdf` | Sim |
| `analise/gerar_tabelas_figuras.py` | Sim |
| `artefatos/saidas-brutas/*.json` | Opcional, com autorização |
| Código do produto e catálogo | **Não** (proprietários) |

## Checklist antes de publicar

- [ ] O autor leu o manuscrito inteiro e aprovou a versão final.
- [ ] Autoria, afiliação, ORCID e CRediT confirmados (`declaracoes.md` §1).
- [ ] Conflitos e financiamento confirmados (§2–3).
- [ ] Declaração de uso de IA aprovada (§4).
- [ ] Origem sintética de S2/GUI-146 confirmada (§5).
- [ ] Licença escolhida e autorização para expor slugs do catálogo (§6).
- [ ] PDF final regenerado após as edições do autor, com DOI reservado inserido, se desejado.
- [ ] **Autorização expressa do autor para publicar**, sabendo que os metadados ficam públicos e o DOI é permanente.
