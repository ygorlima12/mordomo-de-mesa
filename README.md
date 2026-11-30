# Mordomo de mesa

Um companion de mesa para home office: um tablet velho vira o rosto de um "mordomo" que
cuida da sua rotina enquanto você trabalha. Ele lembra de beber água e de levantar, mostra a
agenda e o botão de entrar na reunião, controla a música e o volume do computador, mostra
processador, memória e placa de vídeo, a bateria do fone e do mouse, quanto você já usou do
Claude Code e atalhos de um toque para abrir pastas, sites, programas e fluxos do n8n.

Tudo roda num servidor Node no seu computador Windows e aparece no tablet pela rede Wi-Fi de
casa. Sem nuvem, sem conta, sem chave de API: os únicos dados que saem do computador são o clima
(Open-Meteo) e a sua agenda, lida por você mesmo pelo endereço iCal.

Feito por [Ygor Lima](https://github.com/ygorlima12) como hobby, com o Claude Code. Está em uso
diário na mesa dele; não é um produto. Issues e pull requests são bem-vindos (veja
[CONTRIBUTING.md](CONTRIBUTING.md)).

## O que precisa

- Um **computador Windows 10 ou 11** que fica ligado enquanto você trabalha, com o
  [Node.js](https://nodejs.org) 20 ou mais novo instalado.
- Um **tablet ou celular** antigo (Android ou iPad), na mesma rede Wi-Fi, com qualquer navegador.
  No Android, o [Fully Kiosk Browser](https://www.fully-kiosk.com/) deixa em tela cheia e sempre ligado.
- Opcional: placa NVIDIA (mostra a GPU), fone/mouse Bluetooth (mostra a bateria), Google Agenda,
  Claude Code, n8n.

Sem o computador ligado, o tablet continua funcionando com relógio, clima, água, tempo sentado
e foco: o que depende do computador some e volta sozinho.

## Instalar

1. Baixe este repositório (Code › Download ZIP, ou `git clone`) e descompacte em uma pasta sua.
2. Dê dois cliques em `iniciar-mordomo.bat`. Na primeira vez ele instala e compila o app.
   A janela mostra o endereço para abrir no tablet (algo como `http://192.168.x.x:4173`).
3. Se o Windows perguntar, permita o Node.js em redes privadas. Sem isso o tablet não conecta.
4. Abra esse endereço no navegador do tablet. Nos ajustes (canto de cima, à esquerda), coloque
   seu nome, a cidade do clima e os horários de expediente.
5. Com tudo funcionando, feche a janela e dê dois cliques em `ativar-inicio-automatico.bat`.
   A partir daí o mordomo sobe sozinho, sem janela, sempre que você entrar no Windows.

`desativar-inicio-automatico.bat` desfaz o passo 5 e encerra o mordomo. Vale reservar o IP do
computador no roteador, para o endereço não mudar.

As configurações do servidor ficam em `mordomo.config.json`, criado na primeira execução
(há um `mordomo.config.example.json` para consultar). Esse arquivo guarda o endereço secreto
da sua agenda, então ele está no `.gitignore`: não o envie para lugar nenhum.

## Desenvolver

```bash
npm install
npm run dev      # app com recarga automática (sem a parte do servidor)
npm run build    # compila para dist/
npm run servir   # servidor completo em http://localhost:4173
```

Depois de mudar o código, rode `npm run build` e recarregue a página no tablet.

## O que vem do computador

Com o servidor rodando no computador, o mordomo também mostra:

- **Computador:** uso do processador e da memória. Com placa NVIDIA e o driver instalado,
  aparece também o uso e a temperatura da placa de vídeo.
- **Música:** o que está tocando no Windows (Spotify, navegador, etc.), com botões de voltar,
  tocar/pausar e avançar. Só funciona no Windows 10 ou mais novo.
- **Volume:** o volume da saída de som padrão do Windows, com botões de diminuir, aumentar e silenciar.
- **Bateria:** fones, mouse e teclados Bluetooth que informam bateria ao Windows (os mesmos que
  aparecem com porcentagem em Configurações > Bluetooth). Aparelhos com receptor USB próprio,
  como Logitech Unifying/Bolt ou os sem fio de jogos, não informam a bateria ao Windows e ficam de fora.
  Abaixo de 20%, o mordomo avisa.
- **Agenda:** o próximo compromisso. Dez minutos antes, o mordomo avisa.
- **Reuniões:** se o convite tem link do Google Meet, Zoom, Teams ou Webex, aparece "Entrar". Cinco minutos
  antes, o botão do Início vira "Entrar na reunião" e abre o link no navegador do computador.
- **Microfone:** o botão embaixo dos olhos mostra se o microfone padrão do Windows está ligado e
  liga ou silencia com um toque. É o mudo do Windows: o Meet não vê o seu áudio, mas continua
  mostrando o próprio botão de microfone como ligado.
- **Atalhos:** bloquear o computador, recorte de tela e os que você criar (veja abaixo).

Se o computador estiver desligado, essas partes somem e o resto continua funcionando.

### Ligar a agenda

1. No Google Agenda, abra Configurações, escolha a sua agenda e copie o
   "Endereço secreto no formato iCal".
2. Abra `mordomo.config.json` (o servidor cria o arquivo na primeira vez que roda) e cole o
   endereço entre aspas: `{ "agendas": ["https://calendar.google.com/calendar/ical/.../basic.ics"] }`.
   Dá para colocar mais de um, separados por vírgula.
3. Em até cinco minutos o compromisso aparece. Não precisa reiniciar.

Para mudar o período, acrescente `"diasDeAgenda": 30` (de 1 a 60) no mesmo arquivo.

Esse endereço dá acesso de leitura à sua agenda inteira: não compartilhe e não envie para o
Git (o arquivo já está no `.gitignore`).

### Ligar os limites do Claude

A tela Claude mostra quanto da sessão de 5 horas e da semana você já usou. Os números vêm da
linha de status do Claude Code, que é a forma oficial de lê-los, e valem para planos Pro e Max.

1. Abra `~/.claude/settings.json` (na sua pasta de usuário) e acrescente, trocando o caminho
   pelo da sua pasta e usando barras normais:

   ```json
   "statusLine": {
     "type": "command",
     "command": "node \"C:/caminho/para/mordomo/ferramentas/limites-claude.mjs\""
   }
   ```

2. Abra o Claude Code e mande qualquer mensagem. Depois da primeira resposta, os números aparecem
   na linha de status do Claude Code e na tela Claude do mordomo.

Os números só se atualizam enquanto você usa o Claude Code neste computador, com o mordomo ligado.
Se você já tem uma linha de status configurada, esta substitui a anterior.

### Presença: sentado, em reunião ou fora da mesa

O tempo sentado conta sozinho, sem precisar de "Levantei" e "Voltei" (os botões continuam valendo).
O mordomo junta três sinais do computador:

- **Mouse e teclado.** Sem nenhum sinal por 5 minutos, ele entende que você saiu e pausa a contagem
  desde o último toque. Quando você mexe de novo, ele recomeça.
- **Câmera ou microfone em uso** por qualquer app (Meet, Zoom, Teams, WhatsApp): você está
  **em reunião**. Ficar sem mexer não conta como saída, os olhos entram em modo foco, os sons de
  aviso ficam mudos e o aviso de levantar espera a chamada acabar.
- **Vídeo ou aula tocando** no navegador: você está **assistindo**, e também não conta como saída.
  Música (Spotify e parecidos) não conta, porque continua tocando com você fora da mesa.

Se você sair por pelo menos 3 minutos e voltar antes dos 5, ele conta como pausa e zera o tempo
sentado. **Modo reunião:** quando uma chamada começa com música tocando, a música pausa, e volta
quando a chamada acaba.

Para mudar os tempos, ou desligar a pausa da música, acrescente no `mordomo.config.json`:
`"presenca": { "ausenteMin": 5, "pausaMin": 3, "modoReuniao": true }`.

### Criar atalhos

Nova reunião, Bloquear o computador e Recorte de tela já vêm prontos.

**Nova reunião** abre `https://meet.new` no navegador, espera a sala do Google Meet abrir e deixa o
link copiado no computador (`https://meet.google.com/abc-defg-hij`), pronto para colar no WhatsApp.
O mordomo também fala o link no tablet. Ele usa o Zen Browser se achar a instalação; se não, o
navegador padrão do Windows. Para escolher outro, acrescente no `mordomo.config.json`:
`"navegador": "C:/Program Files/Zen Browser/zen.exe"`. O navegador precisa estar com a sua conta
Google entrada. Para achar o link, o mordomo lê o título da janela do Meet; se não conseguir, usa
Ctrl+L e Ctrl+C na barra de endereço. Para os seus, acrescente `"atalhos"` no
`mordomo.config.json` (até 16):

```json
{
  "agendas": ["..."],
  "atalhos": [
    { "nome": "Projetos", "abrir": "C:/Users/voce/Documentos/Codes" },
    { "nome": "n8n", "abrir": "https://seu-n8n.com" },
    { "nome": "Relatório", "fluxo": "https://seu-n8n.com/webhook/relatorio" }
  ]
}
```

- `abrir` com um endereço `https://` abre o site; com o caminho de uma pasta, abre a pasta no Explorer.
  Programas e arquivos não abrem por aqui, só pastas.
- `fluxo` chama o endereço com um POST (`{"origem":"mordomo","quando":"..."}`). No n8n, use o
  gatilho Webhook com o método POST e o endereço de produção.

**Atalhos de vários passos.** Um botão pode fazer uma sequência. Cada passo é uma destas coisas:

```json
{
  "nome": "Modo aula",
  "passos": [
    { "musica": "pausar" },
    { "microfone": "ligar" },
    { "reuniao": "proxima" },
    { "abrir": "C:/Users/voce/Aulas" },
    { "esperar": 2 },
    { "abrir": "spotify:playlist:37i9dQZF1DX8NTLI2TtZa6" }
  ]
}
```

- `"abrir"`: site (`https://...`), pasta ou link do Spotify (`spotify:...`).
- `"programa"`: um `.exe`, com `"argumentos"` opcionais. Por exemplo, para abrir um projeto no
  Antigravity: `{ "programa": "C:/.../Antigravity.exe", "argumentos": ["C:/Codes/meu-projeto"] }`.
- `"musica"`: `"pausar"` ou `"tocar"`. `"microfone"`: `"ligar"` ou `"desligar"`.
- `"reuniao"`: `"proxima"` entra na reunião da agenda (a que está acontecendo ou começa em até
  30 minutos); `"nova"` cria uma sala no Meet e copia o link.
- `"fluxo"`: chama um webhook (n8n). `"bloquear": true` e `"recorte": true` fazem o mesmo que os atalhos prontos.
- `"esperar"`: segundos (até 30).

Até 12 passos. Se um passo falhar, os outros seguem, o botão mostra "Não deu" e o `mordomo.log`
diz qual foi.

Aparecem na próxima atualização da tela. Não precisa reiniciar. Se um atalho mostrar "Não deu", o
motivo fica no `mordomo.log`.

### Ligar os avisos do Claude Code

O mordomo avisa quando uma conversa do Claude Code termina ou fica esperando você, e deixa
responder no tablet os pedidos de permissão, a aprovação de plano e as perguntas de múltipla
escolha (uma de cada vez). Funciona no terminal e na extensão da IDE (VS Code, Antigravity).

1. Reinicie o servidor (os dois `.bat` de início automático). Na primeira vez ele cria um código de
   6 números em `"codigoDoTablet"`, no `mordomo.config.json`.
2. Dê dois cliques em `ligar-avisos-do-claude.bat`. Ele acrescenta os hooks no
   `~/.claude/settings.json` (guarda uma cópia em `settings.json.antes-do-mordomo`) e mostra o código.
3. No tablet, abra os ajustes e digite o código em "Código do tablet".
4. Abra uma conversa nova no Claude Code.

Quem responde: o pedido vai para o tablet quando ele está ligado e você está há mais de 45 segundos
sem mexer no computador. Enquanto ele espera no tablet, o Claude Code fica parado nesse ponto. Se você
mexer no mouse ou no teclado, ou tocar em "Responder no computador", o pedido volta para o
computador e aparece como sempre. Depois de 9 minutos sem resposta, ele volta sozinho.

Sem o código, o tablet não vê nem responde nada do Claude Code. Errar o código 20 vezes bloqueia as
respostas por 10 minutos. Pelo tablet dá para permitir uma vez ou negar; regras de "sempre permitir"
ficam só no computador. Para tirar tudo, use `desligar-avisos-do-claude.bat`.

### Se algo não aparecer

O servidor anota os problemas em `mordomo.log`, na pasta do projeto. O endereço
`http://localhost:4173/api/estado` mostra os dados brutos que o tablet recebe.

Qualquer aparelho na sua rede Wi-Fi consegue ver esses dados e usar os botões (música, volume,
microfone, reunião e atalhos).
Use só em rede de casa.

## Como usar

À esquerda ficam os olhos, a fala do mordomo e, fixos embaixo, o microfone e o volume do computador
(arraste a barra, ou toque no alto-falante para silenciar). À direita fica o painel, com
tudo à vista numa tela só, sem abas:

- **Relógio:** hora, data e clima.
- **Agenda:** o compromisso atual ou o próximo e o seguinte. Se tiver link de reunião, o botão "Entrar"
  abre no computador (fica destacado cinco minutos antes).
- **Rotina:** copos de água e tempo sentado, com "Bebi um copo" e "Levantei" (ou "Voltei").
- **Música:** o que está tocando, com voltar, tocar/pausar e avançar.
- **Computador:** processador, memória e placa de vídeo. Uma bateria abaixo de 20% aparece em âmbar.
- **Claude:** sessão e semana, com a risca azul do ritmo.
- **Atalhos:** os quatro primeiros, e "Mais" para os outros.

Toque no nome de um bloco (ou em qualquer parte dele fora dos botões) para abrir o detalhe: a agenda
completa, os gráficos do computador e as baterias, o foco de 15, 25 ou 45 minutos, todos os
atalhos. "Painel" volta, e depois de um minuto sem toque ele volta sozinho.

Na hora de levantar ou a dez minutos de um compromisso, o app volta sozinho para o painel e avisa.
Fora do expediente sobram o relógio e o resumo do dia; "Ainda estou trabalhando" libera mais uma hora.
No canto de cima, à esquerda, ficam a tela cheia e os ajustes: nome, metas, horários e cidade do clima.

Atalhos de teclado para testar no computador: `A` (água), `L` (levantei), `S` (sentei).

Tudo fica salvo no próprio aparelho (localStorage) e os contadores zeram a cada dia.

## Desenho

O visual foi polido com a skill [unslop](https://github.com/heydamir/unslop), de Damir Sokolovsky
([@heydamir](https://x.com/heydamir)), licença CC BY 4.0. As regras ficam no topo de `src/styles.css`:
fundo grafite neutro, cor só nos olhos, azul quer dizer "agora", âmbar quer dizer "atenção".

## Estrutura

```
src/
  App.tsx              telas e regras do mordomo
  config.ts            ajustes, estado do dia e armazenamento
  events.ts            canal de eventos (toque, teclado e, depois, ESP32)
  phrases.ts           as falas do mordomo
  weather.ts           clima pelo Open-Meteo, sem chave
  computador.ts        dados que vêm do servidor: PC, música e agenda
  components/Face.tsx  os olhos e as expressões
  components/Settings.tsx
  styles.css           cores por humor e layout
server.mjs             servidor: entrega o app e responde em /api
servidor/
  pc.mjs               processador, memória e placa de vídeo
  midia.mjs            música tocando e comandos
  agenda.mjs           leitor de agenda iCal
  claude.mjs           limites de uso do Claude
  sistema.mjs          volume, microfone e bateria dos aparelhos Bluetooth
  acoes.mjs            abrir reunião, site ou pasta, bloquear, recorte e fluxos
  claudecode.mjs       conversas do Claude Code e pedidos que esperam no tablet
  presenca.mjs         sentado, assistindo, em reunião ou fora da mesa; modo reunião
windows/midia.ps1      conversa com os controles de mídia do Windows
windows/sistema.ps1    lê e ajusta o volume e o microfone e lê as baterias
windows/reuniao.ps1    cria a sala no Meet e copia o link
ferramentas/limites-claude.mjs   linha de status do Claude Code que avisa o mordomo
ferramentas/claude-code.mjs      hooks do Claude Code (avisos, perguntas e permissões)
ferramentas/ligar-avisos-claude.mjs  liga ou desliga esses hooks no settings.json
```

## Ideias abertas

- **ESP32 com sensores** (presença na cadeira, copo na mesa). Todo comando passa por
  `src/events.ts`: um cliente MQTT só precisa chamar `emit("agua")`, `emit("sentou")` e
  `emit("levantou")`. O resto do app não muda.
- **Linux e macOS.** Hoje a parte do computador (`servidor/` e `windows/`) usa PowerShell e
  APIs do Windows. O app do tablet e a agenda já são multiplataforma.
- Spotify direto pela API, outros calendários, mais fontes de presença.

Abra uma issue para conversar antes de fazer algo grande.

## Licença

[MIT](LICENSE). O visual segue a skill [unslop](https://github.com/heydamir/unslop), de Damir
Sokolovsky, licença CC BY 4.0.
