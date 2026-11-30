# Contribuindo

Obrigado por querer melhorar o mordomo. Algumas combinações para a casa ficar em ordem:

- **Conversa antes de código grande.** Abra uma issue contando o que quer fazer. Coisas pequenas
  (erro de texto, bug com reprodução clara) podem ir direto de pull request.
- **Em português.** Código, comentários, nomes de arquivo e textos do app são em português,
  como o resto do projeto. Nomes de API externas e bibliotecas ficam como são.
- **Sem dados seus.** Nunca envie `mordomo.config.json`, `mordomo.claude.json` ou `mordomo.log`.
  Eles já estão no `.gitignore`; confira o `git status` antes do commit.
- **Funciona sem o computador.** Tudo que vem do servidor deve sumir com elegância quando ele
  está desligado. O tablet precisa continuar útil só com relógio, água, tempo sentado e foco.
- **Visual.** Siga as regras do topo de `src/styles.css`: fundo grafite neutro, cor só nos olhos,
  azul quer dizer "agora", âmbar quer dizer "atenção". Nada de brilho, sombra colorida ou gradiente.
- **Rode `npm run build`** antes de abrir o PR: ele faz a checagem de tipos.

## Onde cada coisa mora

Veja a seção "Estrutura" do README. Resumindo: `src/` é o app do tablet, `server.mjs` e
`servidor/` são o servidor Node, `windows/` são os scripts PowerShell que falam com o Windows,
`ferramentas/` são os scripts da integração com o Claude Code.

## Ideias que a gente adoraria receber

Suporte a Linux/macOS para a parte do servidor, o ESP32 com sensores, Spotify pela API,
outros calendários. Veja "Ideias abertas" no README.
