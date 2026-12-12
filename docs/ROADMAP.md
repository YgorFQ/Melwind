# Roteiro

1. Fundação portátil, pesquisa de referências, banco e fronteiras dos módulos.
2. Biblioteca, capas, busca, filtros, reprodução, favoritos, playlists e ajustes locais de tags.
3. Fortalecer a edição de tags em arquivos com verificação de preservação por formato, escrita mediante autorização e testes de falha e recuperação.
4. Ampliar os testes do aplicativo em Rust para sessões longas, medir latência de busca e trocas sucessivas, melhorar a relocação em lote e avaliar outros codecs. A linha de base com 617 e 10 mil registros está em [PERFORMANCE.md](PERFORMANCE.md).
5. Avaliar FFmpeg/FFprobe, importação de playlists, equalização e integrações opt-in. Definir um contrato de extensões quando os módulos internos estiverem estáveis.
