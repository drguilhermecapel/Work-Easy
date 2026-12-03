# Declarações · autoria, conflitos, IA, dados, permissões e ética

Itens marcados com **[AUTOR]** exigem decisão ou confirmação de Guilherme Capel Pasqua antes de qualquer depósito.
Nada aqui foi presumido como aprovado.

## 1. Autoria

**Proposta:** autor único, Guilherme Capel Pasqua.

Fatos verificáveis: todos os commits do diagnóstico (`ddfc0b4`, `4115ef5`, `b2860b5`, `04e58be`, `0eef1de`) estão na conta
GitHub do titular do repositório e foram integrados por PR. Os commits não identificam quem redigiu cada consulta ou rótulo.

Critérios usados (equivalentes aos do ICMJE): contribuição substancial, revisão crítica, aprovação da versão final e
responsabilidade pelo conjunto. Uma ferramenta de IA não cumpre o critério de responsabilidade e não pode ser autora. Essa também
é a regra do arXiv e da prática do Zenodo.

| Papel CRediT | Proposta | Status |
|---|---|---|
| Conceitualização | G. C. Pasqua (definiu IA-03.1 e a regra de decisão em O20) | **[AUTOR]** confirmar |
| Metodologia | G. C. Pasqua, com assistência de IA | **[AUTOR]** confirmar |
| Software | G. C. Pasqua, com código gerado por IA e revisado via PR | **[AUTOR]** confirmar |
| Curadoria de dados (consultas e rótulos) | Gerados com assistência de IA; revisão humana não documentada | **[AUTOR]** declarar se revisou cada rótulo |
| Análise formal | Assistência de IA; G. C. Pasqua revisa | **[AUTOR]** revisar tabelas |
| Redação: rascunho | Assistência de IA | registrado |
| Redação: revisão e edição | G. C. Pasqua | **[AUTOR]** pendente |
| Supervisão e administração | G. C. Pasqua | **[AUTOR]** confirmar |

**Afiliação [AUTOR]:** não há registro de vínculo institucional para este trabalho. Opções: "Pesquisador independente, São Paulo,
Brasil" ou a empresa titular do Work Easy, cujo nome jurídico não aparece no repositório. ORCID: **[AUTOR]** informar.
O Zenodo aceita login por ORCID.

Se outra pessoa (Produto, Operações, QA) escreveu ou revisou consultas de S2/GUI-146, avaliar se ela cabe como coautora ou nos
agradecimentos **[AUTOR]**.

## 2. Conflitos de interesse

Texto proposto: "O autor é titular do software Work Easy, avaliado neste relatório, distribuído sob licença proprietária, e tem
interesse comercial no produto. Não há outros conflitos." **[AUTOR]** completar se houver outros vínculos relevantes, como
consultorias em healthtech ou participações societárias em empresas de busca ou marketplace.

## 3. Financiamento

Proposto: "Sem financiamento externo." **[AUTOR]** confirmar. O custo de ferramentas de IA, se pago pelo autor ou pela empresa,
não precisa ser declarado como financiamento, mas pode ir aos agradecimentos.

## 4. Uso de IA generativa

Texto proposto (segue a exigência do arXiv de relatar uso significativo de IA texto-a-texto; o Zenodo não tem regra para
depositantes):

> O assistente de IA generativa Claude (Anthropic) foi usado para escrever o código do diagnóstico, gerar as consultas sintéticas e
> os rótulos, executar as análises, produzir tabelas e figuras e redigir a minuta deste relatório, sob direção do autor. Todo código
> entrou no repositório por pull request. O autor revisou o texto final e responde integralmente pelo conteúdo, incluindo eventuais
> erros introduzidos pela ferramenta. A IA não é autora.

**[AUTOR]** registrar a versão do modelo usada, se o canal pedir. Essa informação deve ficar fora do repositório, por política
interna de não versionar identificadores de modelo.

Consequência metodológica, declarada no manuscrito: consultas e rótulos produzidos pelo mesmo processo que escreveu as regras
reduzem a independência dos conjuntos.

## 5. Ética

- Não houve participante humano, dado pessoal ou dado de usuário. Todos os textos são sintéticos.
- Por isso, o trabalho fica fora do sistema CEP/Conep (Res. CNS 466/2012; Res. CNS 510/2016) e não foi submetido a comitê.
- A LGPD não se aplica aos textos, que não identificam pessoa natural.
- **[AUTOR]** confirmar que nenhuma consulta de S2 (originada do ensaio de QA em GUI-146) reproduz texto de usuário real.
  O repositório indica origem sintética, mas a fonte no Linear não foi aberta nesta reconciliação.

## 6. Disponibilidade de dados e código, e permissões

| Material | Situação de direitos | Proposta para o depósito |
|---|---|---|
| Manuscrito e figuras | Obra do autor | CC BY 4.0 (padrão do Zenodo; também aceito no arXiv) **[AUTOR]** |
| 122 consultas, rótulos e S1 (CSV) | Produzidos para o projeto, sem terceiros. Rótulos e listas usam slugs do catálogo proprietário (nomes genéricos de ocupações) | CC BY 4.0, **com autorização do titular para expor os slugs** **[AUTOR]** |
| Saídas brutas JSON | Contêm slugs e listas do catálogo proprietário | Incluir com a mesma autorização **[AUTOR]** |
| `analise/gerar_tabelas_figuras.py` | Escrito para este pacote | MIT ou CC BY 4.0 **[AUTOR]** |
| `scripts/diagnose-occupation-search.ts`, `utils/search.ts`, `_shared/assist.ts`, `catalog/areas.json` | `apps/web/LICENSE`: proprietário, todos os direitos reservados | **Não depositar** sem consentimento escrito do titular. Alternativa: disponibilidade mediante solicitação |

A licença escolhida no arXiv é **irrevogável**. No Zenodo, a licença é obrigatória para arquivos públicos, e arquivos restritos
podem ter a licença descrita no campo de descrição.

Texto proposto de disponibilidade:

> As consultas sintéticas, os rótulos, os resultados por consulta e o script de análise estão disponíveis neste depósito sob CC BY 4.0.
> O código avaliado e o catálogo podem ser consultados no repositório público github.com/drguilhermecapel/Work-Easy, no commit
> 8cf0d54. Eles estão sob licença proprietária: a consulta é livre, e a reutilização exige autorização do titular.

Observação: o repositório é público (`visibility: public`, verificado via API em 03/12/2026), embora `apps/web/LICENSE` reserve
todos os direitos. **[AUTOR]** confirmar que manter o repositório público é intencional, porque isso afeta a citação e a
reprodutibilidade.

## 7. Situação editorial

Ver `submissao/registro-de-submissao.md`.
