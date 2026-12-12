# Pesquisa de referências

Foram arquivadas capturas publicadas de Mei Music e Lokal em work/referencias/. São materiais de análise visual.

| Referência | Evidência e leitura |
| --- | --- |
| Mei Music | A ficha pública descreve importação, favoritos, playlists, ordenação, volume por faixa e conversão opcional. As capturas mostram barra lateral estreita, linhas com capa, barra de reprodução persistente e uma tela separada de letra. Os botões de faixa na captura são pequenos e dependem bastante de ícones. Melwind adota nomes acessíveis, alvos maiores e ações por contexto. O aplicativo e seu código não estavam presentes na pasta local, então a tecnologia interna não foi inferida. |
| Lokal | O checkout local 14.3.1 usa Electron/React/Vite e inclui integrações, ferramentas nativas e serviços separados. As capturas da biblioteca e detalhes mostram filtros, tabela e painel contextual. O painel é um bom lugar para informação sobre a faixa. Alguns controles são densos e recursos online ampliam a navegação. A licença do checkout é MIT. |
| TTKMusicPlayer | O README e os arquivos CMake/Qt locais documentam Qt e integração com qmmp. A cobertura de codecs é ampla e o código oferece pontos de referência para separar interface e backend. A amplitude de formatos é uma decisão de integração para uma fase posterior. A licença principal informada é GPLv3. |

O código e os recursos visuais das referências não foram incorporados ao Melwind. [Mei Music](https://store.steampowered.com/app/4578490) · [Lokal](https://github.com/lokal-music/desktop) · [TTKMusicPlayer](https://github.com/Greedysky/TTKMusicPlayer)

| Recurso | Origem | Descrição | Complexidade | Prioridade | Dependências | Estado | Evolução |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Biblioteca | Mei, Lokal | Importar referências e organizar faixas | Média | Alta | SQLite, leitura de tags | Inicial | Observação de alterações e indexação incremental |
| Reprodução | Mei, TTK | Controles persistentes e fila | Média | Alta | Media Foundation e waveOut | Inicial | Reprodução sem intervalo e decodificação alternativa |
| Favoritos e playlists | Mei, Lokal | Coleções editáveis e ordem estável | Média | Alta | SQLite | Inicial | M3U e regras de playlist inteligente |
| Metadados | Lokal | Capa, letra, leitura técnica e edição | Alta | Alta | music-metadata | Ajustes locais | Escrita embutida com preservação |
| Formatos adicionais | TTK | Decodificar formatos não cobertos pelo motor padrão | Alta | Média | FFmpeg ou backend equivalente | Planejado | Fallback local sem conversão prévia |
| Serviços extensíveis | Lokal | Adaptadores para informações externas | Alta | Baixa | API sob adesão | Planejado | Interfaces específicas por provedor |
