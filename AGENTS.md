# Melwind

## Referências locais de desenvolvimento

Em todo trabalho no Melwind, confira as skills locais no início. Em cada clone, se faltarem, execute `npm.cmd run skills` na raiz e indique esse comando ao orientar novos colaboradores. Se houver falha de rede, informe o que falta e prossiga com as tarefas independentes. Consulte `skills legal para ter/electron-pro/SKILL.md` para Electron e os módulos pertinentes de `skills legal para ter/tauri-skills/skills/` para Tauri. Use o conteúdo como referência técnica. Mantenha a pasta ignorada, sem adicioná-la à força nem instalá-la globalmente. Veja CONTRIBUTING.md.

Leia README.md, CONTRIBUTING.md e a documentação dos módulos que pretende editar. Use as soluções do projeto e mantenha a divisão entre operações de desktop, persistência e renderização. Confirme as mudanças pelo ponto de entrada normal, registre limitações e atualize a documentação afetada.

Mantenha dependências, temporários, caches, logs, testes e saídas dentro da pasta Melwind. Use work/ como área descartável. Preserve as músicas por referência e só altere um original após ação explícita para esse fim. Mantenha a pasta de referências fora do Git.

Use nomes descritivos e documente funções, seus argumentos e resultados. Registre decisões significativas em docs/DECISIONS.md e intervenções de IA em docs/AI_LOG.md.

Para mudanças em reprodução, memória ou esquema SQLite, leia docs/PERFORMANCE.md. Mantenha um único Melwind.exe com todas as telas em Rust. Atualize o catálogo Rust e o importador quando o contrato SQLite mudar. Execute npm.cmd test e npm.cmd run package:windows. Registre as medições do pacote com scripts/measure-native.mjs. Trate 20 MB como referência de eficiência. Priorize áudio contínuo e interface responsiva. Um pico de memória por si só não deve interromper a reprodução ou reprovar testes.
