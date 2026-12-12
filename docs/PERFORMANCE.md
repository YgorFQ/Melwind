# Desempenho do Melwind no Windows

## Critérios

A referência de 20 MB orienta as otimizações. A prioridade é preservar a continuidade do áudio, as telas e os controles responsivos. O Melwind não impõe teto de RAM, não esvazia o conjunto de trabalho à força e não interrompe a reprodução quando o consumo aumenta. A referência do Mei Music foi informada pelo usuário. Não houve comparação dos dois programas nas mesmas condições.

## Medição da versão 0.2.0 em 12 de dezembro de 2026

Windows x64 build 26300.9457, MSVC 14.44.35207, SDK 10.0.26100.0, Rust estável e Direct3D 11. Janela normal de 1260 × 800 pontos com biblioteca, capas, fila aberta e duas músicas locais M4A/AAC. Os valores indicam a média e o maior valor amostrado em MiB durante a reprodução, em 72 amostras por cenário.

| Catálogo | RAM privada | Residente total | Comprometida privada |
| --- | ---: | ---: | ---: |
| 617 registros reais | 37,62 / 39,99 | 80,41 / 82,83 | 92,29 / 104,52 |
| 10.000 registros, 9.383 sintéticos | 43,12 / 45,68 | 86,23 / 88,87 | 96,34 / 108,82 |

Os CSV locais estão em `work/ram-AVZ66X/memory.csv` e `work/ram-cgz7P9/memory.csv`. O SHA-256 do executável é `BC51E268B288141DD2C54D6C138B1C44960A72EAD8E76B136F9356F60F6C1D5F`.

Na implementação anterior em Electron, a soma da memória residente dos processos durante reprodução com 617 faixas chegou a 792 MiB e depois a 447 MiB com as primeiras otimizações. Essa soma pode incluir páginas compartilhadas repetidas. Para acompanhar uma regressão, compare a mesma coluna, biblioteca, máquina, janela e sequência de reprodução. A RAM privada costuma ser a métrica mais próxima da coluna de memória da lista de processos do Windows.

## Como a janela economiza memória

- **Catálogo.** SQLite extrai os resumos. A busca normaliza acentos e caixa. Letras, tags nativas completas e caminhos são consultados pelo ID. A fila, os resultados e os grupos usam IDs. A pesquisa e a ordenação preservam a música atual.
- **Listas.** A janela desenha somente linhas visíveis e uma pequena margem calculada por egui. A altura declarada em show_rows precisa coincidir com a linha desenhada. Botões sobrepostos usam interact para preservar a altura. A biblioteca usa 54 pontos e a fila usa 48.
- **Capas.** Uma thread decodifica e centraliza a imagem fora do ciclo da interface. As miniaturas têm 80 ou 320 pixels. A fila de pedidos aceita até 24 itens pendentes. Quando cheia, a janela tenta novamente nos quadros seguintes sem esperar. Cada chave reúne pedidos da mesma imagem e tamanho. O descarte de texturas fora de vista acontece durante atualizações posteriores, após uma margem de 1,5 segundo. O cache persistente guarda as imagens extraídas em data/cache/artwork.
- **Fontes e desenho.** A janela mapeia as fontes instaladas em leitura. O sistema traz para a memória as páginas necessárias. O loop espera por eventos e pelos próximos prazos de atualização. Durante a reprodução, solicita atualização da posição em cerca de 180 ms. Quando minimizado, acompanha o áudio e os trabalhos pendentes sem pintar a janela.
- **Áudio.** O motor C++ ligado ao executável usa uma thread dedicada. O Media Foundation fornece PCM de 16 bits e waveOut usa seis blocos reutilizáveis. O volume é aplicado no fluxo do Melwind. A troca e a busca invalidam leituras antigas. O fim natural espera a saída dos últimos blocos. A pausa preserva o estado do dispositivo.
- **Tarefas pontuais.** A janela inicia o Node.js empacotado ao importar, verificar pastas, atualizar uma referência ou trabalhar com backups. Ele encerra ao devolver o resultado. A reprodução e a navegação usuais usam apenas o processo do Melwind. A recarga dos resumos após alterações e o agrupamento ainda passam pela thread da janela.

## Reproduzir a medição

Use Windows x64, um dispositivo de áudio ativo e duas faixas reproduzíveis no início do catálogo. Para evitar o fim natural durante as verificações, use uma primeira faixa de pelo menos 20 segundos e uma segunda de pelo menos 10. Feche a janela antes de recompilar. Execute na raiz do projeto.

```powershell
npm.cmd run package:windows
npm.cmd test
node scripts/measure-native.mjs
node scripts/measure-native.mjs data/catalog/library.sqlite --large
```

O script cria um perfil em work/ram-*, copia o binário da distribuição e as capas e usa backup SQLite para tirar uma cópia consistente do banco. Ele ajusta referências relativas apenas na cópia. O teste ampliado preenche o catálogo até 10 mil registros, mantendo as duas faixas reais. Ao terminar, retira o binário e as cópias das capas desse perfil. O banco de teste e o CSV permanecem ignorados pelo Git.

O argumento de diagnóstico --measure executa os controles da mesma janela. O teste aplica volume zero às amostras PCM e mantém o dispositivo em funcionamento. Em cerca de 20 segundos registra 80 amostras com intervalos de aproximadamente 250 ms. Confere avanço do relógio, pausa, retomada, salto para 8 s e próxima faixa. Falha de decodificação, posição errada ou poucas amostras válidas reprovam o teste. O valor de RAM é informativo.

| Coluna do CSV | Interpretação |
| --- | --- |
| tick, track | Número da amostra e índice da faixa na fila |
| state | 0 em espera, 1 carregando, 2 tocando, 3 pausado, 4 fim, 5 erro |
| elapsed_ms, error | Posição em milissegundos e código HRESULT |
| private_working_set | RAM residente exclusiva do processo |
| working_set | RAM residente incluindo páginas compartilháveis |
| commit | Memória privada comprometida, inclusive páginas fora da RAM |
| peak_working_set | Maior residente total desde a abertura |

Os contadores em bytes vêm de GetProcessMemoryInfo. A conversão para MiB divide por 1.048.576. A tabela considera apenas state 2 e posição positiva. O máximo amostrado pode diferir do pico de todo o processo. O teste exclui o script de medição, os serviços de áudio, a memória dedicada de vídeo e as tarefas de importação. O consumo depende do driver, da janela, das imagens e do codec.

## Antes de integrar novos recursos

1. Meça antes e depois com a mesma carga. Registre máquina, tamanho do catálogo, formatos, janela, duração, média e máximo. Mantenha arquivos e caminhos pessoais fora do Git.
2. Consulte dados extensos ao abrir o recurso e libere-os ao sair. Evite cópias do catálogo e leituras de disco no envio de áudio. Preserve o histórico da fila e os controles ao mudar de tela.
3. Teste navegação, redimensionamento, listas grandes, busca repetida, troca rápida, pausa, fim automático e reprodução minimizada. Ao mudar o esquema, teste o catálogo anterior e a restauração pelo importador.
4. Para sessões prolongadas, acompanhe crescimento após várias trocas. Meça separadamente a memória do processo auxiliar durante importação e a latência ao reconstruir grupos. Investigue recursos retidos antes de mudar a política de cache.

As medições curtas verificam a saída e o avanço do áudio. A qualidade audível, o uso por várias horas e a compatibilidade com outros dispositivos ainda precisam de validação específica.
