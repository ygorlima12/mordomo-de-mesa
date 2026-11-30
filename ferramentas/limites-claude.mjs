#!/usr/bin/env node
// Linha de status do Claude Code que também avisa o mordomo sobre os limites de uso.
// O Claude Code entrega os dados da sessão em JSON pela entrada padrão; este script mostra
// um resumo na linha de status e repassa só os limites e o nome do modelo para o servidor.
//
// Em ~/.claude/settings.json (use barras normais no caminho, mesmo no Windows):
//   "statusLine": { "type": "command", "command": "node \"C:/caminho/para/mordomo/ferramentas/limites-claude.mjs\"" }
import http from "node:http";

let entrada = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (pedaco) => (entrada += pedaco));
process.stdin.on("end", () => {
  let d = {};
  try {
    d = JSON.parse(entrada);
  } catch {
    // sem JSON válido: mostra uma linha vazia e sai
  }
  const limites = d.rate_limits || {};
  const pct = (j) => (j && typeof j.used_percentage === "number" ? Math.round(j.used_percentage) + "%" : null);

  const partes = [];
  if (d.model && d.model.display_name) partes.push("[" + d.model.display_name + "]");
  if (pct(limites.five_hour)) partes.push("5h " + pct(limites.five_hour));
  if (pct(limites.seven_day)) partes.push("7d " + pct(limites.seven_day));
  if (d.context_window && typeof d.context_window.used_percentage === "number") {
    partes.push("contexto " + Math.round(d.context_window.used_percentage) + "%");
  }
  console.log(partes.join("  "));

  if (!limites.five_hour && !limites.seven_day) return;
  const corpo = JSON.stringify({ rate_limits: limites, model: { display_name: d.model && d.model.display_name } });
  const pedido = http.request(
    {
      host: "127.0.0.1",
      port: Number(process.env.MORDOMO_PORT) || 4173,
      path: "/api/claude",
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(corpo) },
      timeout: 800,
    },
    (resposta) => resposta.resume()
  );
  // mordomo desligado ou lento: a linha de status não pode travar por causa disso
  pedido.on("error", () => {});
  pedido.on("timeout", () => pedido.destroy());
  pedido.end(corpo);
});
