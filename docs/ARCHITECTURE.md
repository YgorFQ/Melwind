# Arquitetura

A janela, a navegação, o estado da reprodução e o acesso ao catálogo ficam em Rust. O processo Melwind.exe cria uma janela com winit e desenha os componentes de egui usando Direct3D 11. O Windows pode usar WARP se a inicialização por hardware falhar. Todas as telas compartilham o mesmo Player e a mesma sessão de áudio.

## Caminho dos dados

1. A inicialização escolhe a raiz do projeto quando o executável está em dist/Melwind dentro do checkout. Fora dele, escolhe a pasta do próprio executável. Os temporários do aplicativo ficam em data/temp.
2. O catálogo SQLite guarda referências e ajustes locais. A janela mantém os resumos, os IDs de playlists e uma fila independente do filtro da tela. Consultas por ID recuperam caminhos e detalhes.
3. O motor C++20 é ligado ao binário por build.rs. Rust mantém a propriedade do motor. A ponte copia o caminho UTF-16 e a thread de áudio usa Media Foundation e waveOut. Uma segunda thread carrega imagens sob demanda.
4. Para importar, verificar pastas, localizar músicas e gerenciar backups, a janela envia um pedido JSON pela entrada padrão de um processo Node.js temporário. Ele usa o módulo src/core/jobs.mjs, devolve um resultado e encerra. A janela recebe a conclusão por um canal, recarrega o catálogo e valida a fila. Uma restauração limpa a fila antes de reutilizar IDs.
5. As músicas externas usam caminhos absolutos. As internas usam caminhos relativos à raiz. Uma referência duplicada encontrada durante a localização exige confirmação antes da união dos registros.

## Diretórios

| Diretório | Conteúdo |
| --- | --- |
| src/rust | Aplicativo desktop e testes Rust |
| native | Áudio, ponte nativa e contadores de memória |
| src/core | Esquema e operações de arquivos |
| tests | Testes do catálogo, processos e áudio sintético |
| scripts | Preparação, compilação, pacote e medição |
| data | Catálogo, cache de capas, backups e temporários locais |
| work | Ferramentas Rust, cache npm, builds e perfis de teste |
| dist/Melwind | Pasta de distribuição |

Os arquivos controlados pelo projeto permanecem na sua raiz. O Windows e os drivers podem manter registros próprios de execução. [Módulos](MODULES.md) · [Desempenho](PERFORMANCE.md)
