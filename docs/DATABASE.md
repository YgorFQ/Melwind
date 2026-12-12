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

## Contrato do catálogo

A janela Rust e as tarefas de importação inicializam o mesmo esquema de src/core/schema.sql com user_version 1. Um banco de versão posterior é recusado. Uma mudança de esquema exige testar a abertura nos dois módulos e a restauração de backups anteriores. A edição conjunta de tags e playlists é transacional. A remoção de uma referência exclui suas associações por chave estrangeira e mantém a música original em disco.

O aplicativo carrega os títulos, artistas, álbuns, termos de busca, duração, estado, favoritos, número da faixa, data de inclusão e chave da imagem. Os caminhos são resolvidos pelo ID. A fila e a pesquisa são temporárias. Volume, tema, aleatoriedade e repetição são salvos no banco.
