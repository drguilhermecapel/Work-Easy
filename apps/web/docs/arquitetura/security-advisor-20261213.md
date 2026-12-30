# Revisão defensiva do Security Advisor

## Escopo e evidência

Leitura de produção em 13/12/2026, aproximadamente 22h34–22h39, horário de São Paulo. Projeto WorkEasy `hlzdgbxygtaklqaoihlq`. A revisão usou o Advisor, catálogos do PostgreSQL e contratos versionados no repositório.

As consultas retornaram apenas metadados e contagens. Nenhuma RPC da aplicação foi executada, nenhum registro de usuário foi consultado e nenhuma permissão, política, configuração ou migração de produção foi alterada.

## Resultado dos controles

A consulta [`security-advisor-readonly.sql`](../../scripts/security-advisor-readonly.sql) retornou **14 verificações PASS**, sendo 11 contratos de acesso e três contagens de referência. A segunda consulta classifica as 373 funções autenticadas pelos marcadores de identidade.

| Grupo do Advisor | Quantidade | Evidência e tratamento |
|---|---|---|
| RLS habilitado sem política | 152 | 148 tabelas em `private` e quatro em `public`. Nenhuma concede acesso direto por tabela ou coluna a `anon` ou `authenticated`. Manter o isolamento declarado. |
| SECURITY DEFINER executável por visitante | 9 | Correspondência exata com as nove assinaturas permitidas em `12_rls_matrix.test.sql`. |
| SECURITY DEFINER executável por autenticado | 373 | Nove funções públicas intencionais, quatro exceções de serviço e 360 funções com referência à identidade da sessão direta ou delegada. |
| Proteção contra senhas vazadas | 1 | Residual aceito na decisão DD143. O produto declara autenticação por código de uso único e revisão desse item caso passe a aceitar senhas. Nenhuma contratação ou alteração automática. |

As nove funções de visitante integram o conjunto de 373 funções autenticadas. As contagens devem ser interpretadas com essa sobreposição.

Também foram verificadas as 95 tabelas restantes de `private`, sem RLS, todas sem privilégios diretos dos clientes. As 55 tabelas de `public` têm RLS habilitado. Todas as 435 funções `SECURITY DEFINER` de `public` possuem `search_path` vazio.

## Classificação das 373 funções

| Categoria | Quantidade | Interpretação da evidência |
|---|---|---|
| Superfície pública intencional | 9 | Assinaturas permitidas pela matriz de acesso versionada. |
| Exceções autenticado e serviço | 4 | Contrato versionado em `219_session_routine_grants.test.sql`. |
| Referência direta à identidade da sessão | 147 | Corpo da função contém referência a `auth.uid()`. |
| Referência delegada à identidade da sessão | 213 | Caminho de chamadas qualificadas a auxiliares de nome único alcança referência a `auth.uid()`. |
| Sem marcador identificado | 0 | A classificação cobre o conjunto atual pelos critérios acima. |
| Total | 373 | Contagem do catálogo coincide com o Advisor. |

A classificação é uma triagem estática dos controles declarados. A presença de `auth.uid()` não demonstra, por si só, validação de titularidade, papel, estado ou todas as condições do negócio. Os testes por domínio e a homologação continuam sendo a evidência comportamental.

O analisador remove comentários e acompanha chamadas qualificadas a `public` e `private`. Só acompanha auxiliares com nome único no esquema, evitando atribuir uma sobrecarga a outra. Ele não interpreta SQL dinâmico, ramos de execução, cadeias construídas em tempo de execução ou o efeito semântico de cada condição.

### As nove assinaturas públicas

| Assinatura | Contrato declarado |
|---|---|
| `available_slots(uuid,date,integer)` | Disponibilidade pública dentro das regras do domínio. |
| `get_provider_page(text)` | Página publicada de prestador elegível. |
| `get_quote_by_token(uuid)` | Acesso ao orçamento por token compartilhado. |
| `is_admin()` | Predicado sobre o papel da própria sessão. |
| `is_provider_approved(uuid)` | Predicado de aprovação pública do prestador. |
| `report_client_error(text,text,text,text,text)` | Telemetria com limites e sanitização, sem retorno de registros. |
| `respond_quote(uuid,boolean,integer)` | Resposta por token, com regras próprias de estado e valor. |
| `search_providers(text,uuid,integer,integer,text,integer)` | Busca pública de prestadores elegíveis. |
| `slug_available(text)` | Disponibilidade de endereço público. |

### As quatro exceções de serviço

`compute_platform_fee(uuid)`, `service_commission_options()`, `service_pro_sales_allowed(uuid)` e `transition_booking(uuid,public.booking_status,text)` permanecem executáveis por `authenticated` e `service_role`, conforme os consumidores de backend e o contrato de testes.

As 14 rotinas de sessão enumeradas em `219_session_routine_grants.test.sql` mantêm execução exclusiva de `authenticated` entre os três papéis verificados.

## Tabelas públicas internas

`assist_usage`, `assist_usage_events`, `trial_claims` e `user_blocks` permanecem com RLS e sem políticas, sem acesso direto dos clientes.

O serviço continua sem grants diretos nas duas tabelas de quota e em `user_blocks`. Em `trial_claims`, os privilégios de tabela do serviço permanecem exatamente `SELECT`, `INSERT` e `DELETE`.

## Regressão reproduzível

O arquivo SQL contém apenas consultas aos catálogos e funções internas de inspeção de privilégios. A primeira consulta emite `check_name`, `status`, `expected` e `actual`. A segunda emite a distribuição das funções.

As verificações de contrato usam `FAIL` se houver divergência. As três contagens de referência usam `REVIEW`, pois uma migração legítima pode adicionar tabelas ou funções. Rever uma mudança intencional inclui atualizar o inventário e seus testes.

Exemplo de execução em uma conexão já autorizada, com transação de leitura somente como proteção adicional.

```bash
PGOPTIONS='-c default_transaction_read_only=on' psql "$DATABASE_URL" --set=ON_ERROR_STOP=1 --file=scripts/security-advisor-readonly.sql
```

O processo `psql` sinaliza erros SQL. A integração automática deve também interpretar as linhas `FAIL` e `REVIEW`, pois o resultado de uma consulta não muda sozinho o código de saída.

## Recomendações

1. Preservar a superfície pública e o bloqueio direto das tabelas conforme os contratos existentes.
2. Executar a consulta após migrações que alterem funções, privilégios, tabelas ou políticas, acompanhada dos testes de autorização já existentes.
3. Manter no CI a matriz `12_rls_matrix`, os testes de auxiliares `126_helper_execute_grants`, as rotinas de sessão `219_session_routine_grants` e as suítes dos domínios alterados.
4. Registrar o aviso de senhas conforme DD143 e reavaliá-lo quando houver mudança do método de login.
5. Tratar a revisão como confirmação de configuração e inventário. Uma conclusão de autorização completa depende dos fluxos negativos e positivos de cada domínio.

Essas medidas concentram esforço em mudanças efetivas de acesso e evidência reproduzível, preservando os fluxos do produto e evitando ampliação de acesso apenas para reduzir avisos informativos.

## Fontes versionadas

- `apps/web/docs/arquitetura/auditoria-de-permissoes-20261129.md`
- `apps/web/docs/DECISOES.md`, decisão DD143
- `apps/web/supabase/tests/database/12_rls_matrix.test.sql`
- `apps/web/supabase/tests/database/219_session_routine_grants.test.sql`
- `apps/web/supabase/migrations/20261213120000_ops_watch.sql`
- `apps/web/supabase/migrations/20261213130000_ride_external_direct.sql`

## Referências do fornecedor

- [Aviso de RLS sem política](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
- [Execução anônima de SECURITY DEFINER](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [Execução autenticada de SECURITY DEFINER](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [Proteção de senhas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

