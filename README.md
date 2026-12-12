# Melwind

Reprodutor de música local para Windows, com biblioteca organizada por faixas, álbuns, artistas, favoritos e playlists. Cada faixa aponta para o arquivo original.

## Abrir

- Na distribuição portátil, abra **Melwind.exe** na pasta `dist/Melwind`. Mantenha os arquivos da distribuição juntos.
- No checkout, execute `.\Melwind.cmd`. No primeiro uso, o script instala as dependências em `node_modules` usando o Node.js 24 ou superior.
- Use **Adicionar pasta** ou **Adicionar arquivos** para montar a biblioteca. Abra os detalhes de uma faixa para conferir as tags e editar os valores usados pelo Melwind.

## Dados

O checkout usa `data/` na raiz. A edição portátil usa `data/` ao lado do executável. O instalador de dependências usa `work/` no checkout para caches e temporários. Em **Configurações** é possível gerar e restaurar backups da biblioteca. Os backups contêm referências às músicas e as edições do catálogo.

[Arquitetura](docs/ARCHITECTURE.md) · [Recursos](docs/FEATURES.md) · [Contribuição](CONTRIBUTING.md)
