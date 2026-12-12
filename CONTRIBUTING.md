# Contribuição

Use Node.js 24 ou superior. No PowerShell, execute a partir da raiz do checkout.

- `./Melwind.cmd` instala as dependências localmente e abre a janela.
- `./scripts/dev.ps1 test` roda os testes do núcleo e a integração desktop. O teste desktop precisa da sessão gráfica do Windows.
- `./scripts/dev.ps1 package` monta a distribuição para Windows em `dist/Melwind`.

Use módulos ES no aplicativo, exceto no bootstrap e preload do Electron. Prefira nomes descritivos, duas posições de recuo, JSDoc para funções e comentários para decisões menos óbvias. A interface usa português do Brasil. Mensagens para o usuário devem indicar qual ação falhou e facilitar a recuperação.

Valide mudanças de dados com arquivos de teste em work/. Verifique reprodução e navegação dentro da janela Electron. Atualize FEATURES, DATABASE ou MODULES quando o contrato do módulo mudar.
