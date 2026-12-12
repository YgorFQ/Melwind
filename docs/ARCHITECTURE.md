# Arquitetura

O processo principal Electron é o único responsável por acessar o sistema de arquivos e o SQLite. O preload isolado fornece um conjunto explícito de operações à interface. A interface HTML/CSS e JavaScript usa um elemento de áudio, controles acessíveis e o protocolo interno do aplicativo.

| Diretório | Finalidade |
| --- | --- |
| src/desktop | Bootstrap, janela, protocolos e diálogo nativo |
| src/core | Banco de dados, biblioteca, leitura de metadados e backup |
| src/ui | Interface, filtros, fila e reprodução |
| scripts | Ambiente de desenvolvimento e empacotamento |
| tests | Testes de persistência, metadata e janela desktop |
| data | Dados gerados na execução local |
| work | Downloads de desenvolvimento e saídas de verificação |
| dist | Distribuição portátil |

A inicialização configura os diretórios do Electron antes de abrir a sessão Chromium. O Windows pode manter registros operacionais próprios de execução. As pastas de perfil do Chromium, cache de capa, temporários, logs e dumps controlados pelo aplicativo ficam em data/. Os diálogos são configurados para evitar a lista de arquivos recentes.

O scanner usa caminhos relativos ao diretório portátil para músicas internas e absolutos para músicas externas. A opção de localizar arquivo atualiza a referência preservando favoritos, edição e playlists. Se o novo caminho já foi indexado, o app pede confirmação para unir os cadastros. Durante a execução, o protocolo de áudio serve somente IDs cadastrados no banco e usa requisições por intervalo para avançar na faixa.
