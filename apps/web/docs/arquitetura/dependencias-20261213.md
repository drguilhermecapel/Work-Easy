# Correção dos avisos de dependências npm

## Escopo e resultado

Em 13/12/2026, o `npm ci` do Web CI registrou dois pacotes vulneráveis, um de severidade alta e outro baixa. A reprodução por `npm audit --package-lock-only --ignore-scripts --json` confirmou os mesmos dois pacotes.

A consulta com `--omit=dev` retornou zero vulnerabilidades. Ambos os pacotes estavam marcados como dependências de desenvolvimento no lock. Sua exposição se concentra nas ferramentas de desenvolvimento e construção.

Após a atualização localizada, a auditoria completa do lock retornou **zero vulnerabilidades conhecidas pelo registro consultado**.

| Componente | Versão anterior | Versão resultante | Motivo |
|---|---|---|---|
| `@capacitor/cli` | 8.6.2 | 8.7.1 | O release oficial incorpora a atualização de segurança de `tar` na mesma major da CLI. |
| `tar` | 7.5.22 | 8.1.8 | Resolvido pelo intervalo oficial `^8.0.2` da CLI, sem override adicional. |
| Override de `minimatch` | 11.0.9 | 11.0.12 | Patch que cobre também as duas correções de cache publicadas após 11.0.10. |

## Alteração

Foram modificados apenas `apps/web/package.json` e `apps/web/package-lock.json`. O lock foi regenerado com `npm install --package-lock-only --ignore-scripts --no-audit --no-fund`.

A comparação estrutural confirmou os três pacotes de desenvolvimento atualizados e quatro dependências de desenvolvimento exclusivas de `tar` removidas. As dependências de produção ficaram inalteradas.

A instalação existente foi preservada durante a primeira rodada de testes. Em seguida, uma instalação limpa do lock atualizado concluiu com 637 pacotes. O CI do conjunto integrado fornece a verificação em Node 22.

## Verificações

- Auditoria completa anterior com um pacote de severidade alta e um de severidade baixa.
- Auditoria anterior sem dependências de desenvolvimento com zero avisos.
- Auditoria completa após a atualização com zero avisos.
- `git diff --check` sem erros nos dois arquivos alterados.
- Release oficial 8.7.1 da CLI confirmado. A alteração publicada atualiza `tar` para `^8.0.2`.
- Compatibilidade de runtime declarada com Node 22 ou superior, compatível com o CI do projeto.
- Integridade SHA-512 dos tarballs de CLI 8.7.1 e `tar` 8.1.8 comparada com o lock.
- Execução isolada de `capacitor --version` retornou 8.7.1.
- Extração isolada dos cinco templates oficiais pela CLI nova. Foram comparados nomes, tipos de entrada, destino dos links simbólicos e SHA-256 de 95 arquivos com a extração anterior dos mesmos templates. Todas as comparações passaram.

| Template | Entradas | Arquivos | Resultado |
|---|---|---|---|
| Android | 94 | 52 | PASS |
| Plugins Cordova Android | 8 | 4 | PASS |
| Plugins Cordova iOS | 5 | 3 | PASS |
| iOS CocoaPods | 25 | 16 | PASS |
| iOS Swift Package Manager | 32 | 20 | PASS |

## Limites e validação de integração

O ensaio isolado usou Node 24.24.0 e reutilizou dependências auxiliares inalteradas da instalação anterior. A instalação limpa e os testes completos no Node 22 do CI continuam sendo a verificação de integração. O ensaio não compilou Android ou iOS, não assinou aplicativos e não publicou artefatos.

O resultado de `npm audit` depende dos avisos disponíveis no registro no momento da consulta. Ele deve ser repetido ao atualizar dependências.

## Evidências

- [Web CI da revisão original](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49154544093)
- [Release oficial Capacitor 8.7.1](https://github.com/ionic-team/capacitor/releases/tag/8.7.1)
- [Correção oficial de tar na CLI](https://github.com/ionic-team/capacitor/pull/8792)
- [Aviso de minimatch corrigido em 11.0.10](https://github.com/advisories/GHSA-3924-r96c-gp9w)
- [Correção complementar em 11.0.11](https://github.com/isaacs/minimatch/security/advisories/GHSA-2mvf-44v5-7m6v)
- [Correção complementar em 11.0.12](https://github.com/isaacs/minimatch/security/advisories/GHSA-49wm-jrhm-7jr8)
- [Aviso de tar com versão corrigida 8.0.2](https://github.com/advisories/GHSA-7c32-79xj-j3jp)

