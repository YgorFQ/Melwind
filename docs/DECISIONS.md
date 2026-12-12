# Decisões técnicas

- A partir da versão 0.2.0, o Melwind usa uma única janela nativa em Rust. O acesso às telas e a continuidade da fila fazem parte dos critérios de desempenho.
- music-metadata reúne a leitura de ID3, Vorbis Comments, APEv2 e iTunes/MP4. A edição inicial usa ajustes no catálogo, mantendo íntegros o áudio e as tags originais. Escrita de tags embutidas pede testes de preservação por padrão e autorização explícita no aplicativo.
- FFprobe é candidato para diagnóstico complementar e FFmpeg para decodificação e conversão de codecs sem suporte no Media Foundation. Devem entrar como ferramentas opcionais e substituíveis, com binário definido pelo usuário ou que acompanhe a distribuição e arquivos temporários dentro de data/. Google APIs são candidatas a módulos opcionais, com consentimento e credenciais locais, depois da validação dos fluxos offline.
- O projeto usa a documentação como base antes da implementação. A referência a SenkoLib é aplicada como separação por responsabilidades, sem assumir uma API específica.

## Desempenho no Windows

O protótipo com duas interfaces foi descartado. A distribuição tem uma entrada, Melwind.exe, e o atalho abre esse mesmo binário. O motor Media Foundation e waveOut foi mantido como uma biblioteca ligada à aplicação. Preservamos o importador e a validação de backups em JavaScript para manter a compatibilidade do catálogo. O Node.js acompanha o pacote e ocupa memória apenas durante esses trabalhos.

Escolhemos egui e winit para as telas em Rust. Durante a migração, a primeira janela em OpenGL registrou 138,16 MiB privados em reprodução. Com Direct3D 11, a medição intermediária ficou em 59,73 MiB. A versão final mapeia as fontes do Windows em leitura e evita copiar arquivos inteiros para memória privada. As medições são observações do conjunto de mudanças nesta máquina. Consulte [PERFORMANCE.md](PERFORMANCE.md).

O instalador local das referências Tauri Skills e Electron Pro continua disponível em cada clone. Os dois frameworks ficam fora do aplicativo distribuído.
