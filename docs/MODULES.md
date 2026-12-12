# Módulos

| Arquivo | Responsabilidade |
| --- | --- |
| src/rust/main.rs | Raiz de dados, fontes, preferências, filtros, fila e comandos de reprodução |
| src/rust/window.rs | Janela winit, eventos, escala e apresentação por Direct3D 11 |
| src/rust/screens.rs | Navegação, pesquisa, cartões, listas virtuais e controles |
| src/rust/dialogs.rs | Edição de faixas e playlists, configurações, seletores e confirmações |
| src/rust/catalog.rs | SQLite, referências, resumos, tags e playlists |
| src/rust/art.rs | Leitura assíncrona, recorte e descarte de texturas |
| src/rust/audio.rs e native/bridge.cpp | Contrato entre o dono Rust do motor e as operações C++ |
| native/audio.cpp | Decodificação, controle de posição e saída PCM |
| src/rust/jobs.rs e src/core/jobs.mjs | Canal de pedidos e resultados das operações de arquivos |
| src/core/schema.sql e database.mjs | Estrutura compartilhada e transações no importador |
| src/core/library.mjs e reference.mjs | Varredura, atualização e resolução de referências |
| src/core/metadata.mjs | Leitura de tags, propriedades técnicas e imagens embutidas |
| src/core/backup.mjs e preferences.mjs | Exportação, validação e recuperação de dados |
| native/measure.h e scripts/measure-native.mjs | Contadores do processo e regressão de reprodução |
| src/rust/tests.rs e tests/ | Testes em perfis isolados criados em work |
