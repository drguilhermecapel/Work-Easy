# Inventário das evidências científicas do Work Easy (03/12/2026)

Leitura de `main` em `8cf0d54`. Critério para virar manuscrito: pergunta definida, desfecho medido com denominador,
artefato reproduzível e resultado que não dependa de dado inexistente.

| Frente | Artefato | Evidência real | Sustenta manuscrito? | Motivo |
|---|---|---|---|---|
| IA-03.1 · classificação de ocupações | `scripts/diagnose-occupation-search.ts`, `scripts/occupation-search-validation.ts`, O20 | 122 consultas sintéticas, 6 conjuntos, 10 regras, reprodutível e congelado por commit | **Sim** (relatório técnico) | Único conjunto com desfechos pré-definidos, denominadores e cronologia verificável |
| IA-08 · fidelidade do resumo de Cuidado | `scripts/audit-care-summary-fidelity.mjs`, O20 | 12 respostas escritas à mão; o validador aceitou 5 de 5 afirmações sem sustentação | Não | Amostra mínima e construída. O achado negativo (a validação estrutural não garante fidelidade) entra no artigo só como limite análogo, e fica registrado em O20 |
| IA-03.2 · seleção de prestadores | `supabase/tests/database/215_provider_selection_shadow.test.sql` | Teste pgTAP com dados fictícios | Não | Teste de correção, sem desfecho populacional |
| IA-04 · áudio e fotos | `test/functions/request-audio-preparation.test.ts`, `image-metadata.test.ts` | Testes de preservação de amostras e pixels | Não | Engenharia de conformidade, sem pergunta científica |
| IA-04 · preferência de mídia | `docs/operacao/pedido-preferencia-midia.sql` | Nenhuma resposta coletada | Não | Sem dados |
| IA-00 · homologação com o fornecedor | O20, GUI-143 | Execução relatada, sem relatório por função | Não | Evidência não comprovada |
| Mobilidade · ensaio econômico D+30 | `scripts/rehearse-mobility-o08.mjs`, O08 | Piloto simulado | Não | Simulação de regras de negócio; nenhum participante |
| Piloto de IA · coorte | O08, O20 | Zero contas na coorte em 02/12 | Não | Sem resultado de campo |

Conclusão: há **um** trabalho científico sustentável. Os demais são testes de engenharia ou dependem de coletas não realizadas.
Este pacote não abre nenhuma avaliação nova para cobrir essas lacunas.
