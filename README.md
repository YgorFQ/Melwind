# Melwind

Reprodutor local para Windows x64. A janela em Rust reúne biblioteca, álbuns, artistas, favoritos, playlists, capas, fila e edição de metadados.

## Abrir

No projeto, dê dois cliques em **Melwind.cmd**. O atalho abre **dist/Melwind/Melwind.exe**. Há um único aplicativo.

Para levar o programa a outro computador, copie a pasta inteira `dist/Melwind` e abra `Melwind.exe`. Mantenha `runtime`, `src` e `node_modules` juntos para importar músicas e gerenciar backups. O pacote inclui as dependências de execução.

## Usar

- Use **Adicionar pasta** ou **Adicionar arquivos**. O Melwind guarda referências aos originais.
- Clique numa faixa para ouvir. Use **Espaço** para pausar e **Ctrl+K** para buscar na coleção selecionada. O botão da fila fica ao lado do controle de volume.
- Crie uma playlist pelo **+** na lateral. Clique nos três pontos de uma faixa para editar as tags locais, escolher playlists, organizar a fila ou localizar um arquivo movido.
- Abra **Configurações** para escolher o tema, verificar pastas, criar um backup ou restaurar o catálogo.

## Dados locais

Dentro do projeto, tanto o atalho quanto o executável usam `data/` na raiz. Quando a distribuição é copiada para outro local, o aplicativo usa `data/` ao lado do executável. Para levar a biblioteca, copie também a pasta de dados ou restaure um backup. Os arquivos de música ficam separados do backup. Caminhos externos podem precisar de atualização.

## Desenvolvimento

Após cada clone, execute `npm.cmd run skills` para baixar [Tauri Skills](https://github.com/full-stack-skills/tauri-skills) e [Electron Pro](https://github.com/fathah/hermes-desktop/tree/main/.agents/skills/electron-pro) na pasta ignorada `skills legal para ter/`. Instale Node.js 24+ e Visual Studio Build Tools com MSVC e Windows SDK para compilar. O script prepara o Rust dentro de `work/`. Rode `npm.cmd run package:windows` após mudar o código.

[Contribuição](CONTRIBUTING.md) · [Arquitetura](docs/ARCHITECTURE.md) · [Recursos](docs/FEATURES.md) · [Medições e otimizações](docs/PERFORMANCE.md)
