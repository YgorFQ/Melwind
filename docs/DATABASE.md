# Banco de dados

O SQLite local usa chaves estrangeiras e versionamento com user_version.

| Tabela | Conteúdo |
| --- | --- |
| tracks | Referência, tags embutidas, informações técnicas, ajustes locais, hash de capa, estado de disponibilidade e favorito |
| folders | Diretórios escolhidos para reindexação |
| playlists | Nome, ID e data de criação |
| playlist_tracks | Associação única de playlist com faixa e posição |
| settings | Preferências com valores codificados em JSON |

Uma referência é um caminho absoluto para arquivo externo ou um caminho relativo à raiz portátil para arquivo interno. As alterações de tags usadas pelo Melwind têm precedência sobre as tags lidas do arquivo. Edição vazia volta a usar a tag embutida. Campos técnicos só vêm da inspeção do arquivo. Capas extraídas ficam num cache endereçado por SHA-256.

O backup JSON versionado contém as linhas do catálogo, playlists e preferências. A restauração é transacional. O cache de capa pode ser recriado pela reindexação. Backup e restauração operam sobre o catálogo, que referencia os arquivos de áudio separadamente.
