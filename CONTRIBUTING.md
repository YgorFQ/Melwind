# Contribuição

## Preparar e testar no Windows x64

Use Node.js 24 ou superior, Visual Studio 2022 Build Tools com MSVC C++ e Windows SDK. Execute os comandos na raiz do checkout pelo PowerShell.

1. Rode `npm.cmd run skills` após cada clone.
2. Rode `npm.cmd run package:windows`. O script instala dependências npm ausentes, prepara Rust estável MSVC em work/cargo e work/rustup, compila com Cargo.lock e monta dist/Melwind. A primeira compilação requer internet.
3. Rode `npm.cmd test` para testar o núcleo, o processo auxiliar e a interface Rust em memória. Use `./Melwind.cmd` para conferir a janela real. Ele abre o último pacote e compila se o executável faltar. Feche o aplicativo e empacote novamente depois de editar os fontes.
4. Siga [PERFORMANCE.md](docs/PERFORMANCE.md) para validar a reprodução na distribuição. Para testar o importador empacotado, defina `$env:MELWIND_TEST_PACKAGE='1'` e rode `node --test tests/jobs.test.mjs`.

Use os scripts para manter os caches dentro do projeto. Para chamar Cargo diretamente em uma sessão de desenvolvimento, use os caminhos de CARGO_HOME, RUSTUP_HOME, CARGO_TARGET_DIR e TEMP definidos em scripts/build-native.ps1. Respeite Cargo.lock e package-lock.json.

## Mudanças

Mantenha um único aplicativo em Rust. Separe a apresentação, o banco e o áudio. Use rustfmt, C++20 no motor e módulos ES com duas posições de recuo no importador. Documente argumentos, resultados e decisões. Use português do Brasil na janela. Valide com perfis em work/. Atualize a documentação e os testes ao alterar contratos.

## Skills de desenvolvimento

Execute `npm.cmd run skills` após clonar o Melwind ou quando faltar uma das referências. O comando usa Node.js 24+, acesso ao GitHub e o tar.exe do Windows. Também funciona via `node scripts/setup-skills.mjs`. A execução do player é independente dessas referências.

| Origem | Destino dentro de `skills legal para ter/` | Quando consultar |
| --- | --- | --- |
| [Tauri Skills](https://github.com/full-stack-skills/tauri-skills) | `tauri-skills/skills/<nome>/SKILL.md` | Estudos e implementações com Tauri |
| [Electron Pro](https://github.com/fathah/hermes-desktop/tree/main/.agents/skills/electron-pro) | `electron-pro/SKILL.md` | Processo principal, preload, IPC e empacotamento do Electron |

O instalador verifica SHA-256 e extrai os arquivos em uma área temporária de work/ antes de publicar cada pasta local. Ele preserva instalações existentes. Para reparar uma pasta incompleta, renomeie a pasta afetada dentro do diretório ignorado e rode o comando novamente. Para atualizar as versões compartilhadas, revise os commits de origem, atualize as revisões e hashes em scripts/setup-skills.mjs e teste em um clone limpo. Versione o script e as instruções. Mantenha o material baixado fora do Git e da distribuição.
