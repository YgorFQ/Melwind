# Registro de desenvolvimento com IA

## 2026-12-12

Codex documentou a fase inicial, analisou as referências e criou a estrutura portátil, o catálogo, a interface, os testes e a distribuição. As decisões iniciais estão em DECISIONS.md. Consulte o histórico para alterações de comportamento e o roteiro para funcionalidades futuras.

Codex mediu a biblioteca real em um perfil de teste isolado e implementou renderização virtual, geração de miniaturas, leitura incremental do SQLite e atualizações parciais dos controles. O teste de janela verifica o fim das listas com 1.001 entradas.

Codex criou o reprodutor Win32, o fluxo de troca de modo, a compilação e o teste de RAM com perfil descartável. A avaliação incluiu reprodução de M4A/AAC, troca de janela com WAV, pausa, busca e retomada. Consulte PERFORMANCE.md para métricas e limitações.

A pedido do usuário, os 20 MB passaram a ser uma referência indicativa. O script relata o consumo independentemente do valor medido e mantém as verificações funcionais de reprodução. A saída aceita blocos PCM de tamanho variável com amostras completas.

Codex adicionou a preparação local das referências Tauri Skills e Electron Pro, o lembrete de desenvolvimento e a exclusão da pasta no Git. Consulte CONTRIBUTING.md para reproduzir a instalação.

## 2026-12-12 · Consolidação em Rust

Codex retirou as duas interfaces anteriores do projeto ativo, preservou o motor de áudio e reuniu as telas em um executável Rust. O pacote, o atalho e os testes usam a mesma compilação. A biblioteca anterior foi aberta pelo caminho da raiz. A validação incluiu inspeção visual da janela, importação e recuperação em perfil temporário e reprodução com 617 e 10 mil entradas. Os testes e a metodologia atual estão em PERFORMANCE.md.
