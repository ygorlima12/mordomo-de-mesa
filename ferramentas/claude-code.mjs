#!/usr/bin/env node
// Hooks do Claude Code que conversam com o mordomo (instale com ligar-avisos-do-claude.bat).
//   prompt     você mandou uma mensagem: "trabalhando"
//   fim        a resposta terminou
//   aviso      o Claude Code está esperando você
//   pergunta   perguntas de múltipla escolha e aprovação de plano (podem ser respondidas no tablet)
//   permissao  pedido de permissão para uma ferramenta (pode ser respondido no tablet)
//
// Se o mordomo estiver desligado ou algo der errado, o script sai calado e tudo continua
// como sempre no Claude Code.
import http from "node:http";

const evento = process.argv[2];
const porta = Number(process.env.MORDOMO_PORTA) || 4173;
const espera = evento === "pergunta" || evento === "permissao";

let entrada = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (pedaco) => (entrada += pedaco));
process.stdin.on("end", () => {
  let d = {};
  try {
    d = JSON.parse(entrada);
  } catch {
    process.exit(0);
  }
  // só o necessário sai daqui
  const corpo = {
    evento,
    session_id: d.session_id,
    cwd: d.cwd,
    notification_type: d.notification_type,
    message: d.message,
    last_assistant_message: typeof d.last_assistant_message === "string" ? d.last_assistant_message.slice(0, 2000) : undefined,
    tool_name: espera ? d.tool_name : undefined,
    tool_input: espera ? d.tool_input : undefined,
  };
  const dados = JSON.stringify(corpo);
  const req = http.request(
    {
      host: "127.0.0.1",
      port: porta,
      method: "POST",
      path: espera ? "/api/claude-code/pedido" : "/api/claude-code/evento",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(dados) },
    },
    (res) => {
      let resposta = "";
      res.setEncoding("utf8");
      res.on("data", (pedaco) => (resposta += pedaco));
      res.on("end", () => {
        if (espera && res.statusCode === 200) {
          try {
            const saida = JSON.parse(resposta);
            if (saida && saida.hookSpecificOutput) process.stdout.write(JSON.stringify(saida));
          } catch {
            // resposta estranha: deixa o Claude Code perguntar normalmente
          }
        }
        process.exit(0);
      });
    }
  );
  // avisos não podem atrasar o Claude Code; pedidos esperam a resposta (até 9 minutos)
  req.setTimeout(espera ? 570000 : 3000, () => req.destroy());
  req.on("error", () => process.exit(0));
  req.end(dados);
});
