#!/usr/bin/env node
// Liga (ou desliga, com --desligar) os avisos do Claude Code no mordomo.
// Acrescenta os hooks no arquivo de configuração do Claude Code (~/.claude/settings.json),
// sem mexer no resto, e guarda uma cópia do arquivo antes.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desligar = process.argv.includes("--desligar");
const script = fileURLToPath(new URL("./claude-code.mjs", import.meta.url)).replace(/\\/g, "/");
const arquivo = join(homedir(), ".claude", "settings.json");
const configMordomo = fileURLToPath(new URL("../mordomo.config.json", import.meta.url));

const comando = (evento) => `node "${script}" ${evento}`;
const HOOKS = {
  UserPromptSubmit: [{ hooks: [{ type: "command", command: comando("prompt"), timeout: 5 }] }],
  Stop: [{ hooks: [{ type: "command", command: comando("fim"), timeout: 5 }] }],
  Notification: [
    { matcher: "idle_prompt|permission_prompt|elicitation_dialog", hooks: [{ type: "command", command: comando("aviso"), timeout: 5 }] },
  ],
  PreToolUse: [{ matcher: "AskUserQuestion|ExitPlanMode", hooks: [{ type: "command", command: comando("pergunta"), timeout: 600 }] }],
  PermissionRequest: [{ hooks: [{ type: "command", command: comando("permissao"), timeout: 600 }] }],
};

const doMordomo = (grupo) =>
  grupo && Array.isArray(grupo.hooks) && grupo.hooks.some((h) => h && typeof h.command === "string" && h.command.includes("claude-code.mjs"));

let config = {};
if (existsSync(arquivo)) {
  try {
    config = JSON.parse(readFileSync(arquivo, "utf8").replace(/^﻿/, ""));
  } catch (e) {
    console.error("Nao consegui ler " + arquivo + " (" + e.message + "). Corrija o arquivo e rode de novo.");
    process.exit(1);
  }
  copyFileSync(arquivo, arquivo + ".antes-do-mordomo");
}

const hooks = config.hooks && typeof config.hooks === "object" ? config.hooks : {};
// tira os hooks antigos do mordomo e mantém os seus
for (const evento of Object.keys(hooks)) {
  if (Array.isArray(hooks[evento])) hooks[evento] = hooks[evento].filter((g) => !doMordomo(g));
  if (Array.isArray(hooks[evento]) && hooks[evento].length === 0) delete hooks[evento];
}
if (!desligar) {
  for (const [evento, grupos] of Object.entries(HOOKS)) hooks[evento] = [...(hooks[evento] || []), ...grupos];
}
if (Object.keys(hooks).length) config.hooks = hooks;
else delete config.hooks;

mkdirSync(dirname(arquivo), { recursive: true });
writeFileSync(arquivo, JSON.stringify(config, null, 2) + "\n");

if (desligar) {
  console.log("Avisos do Claude Code desligados.");
} else {
  let codigo = "";
  try {
    codigo = JSON.parse(readFileSync(configMordomo, "utf8").replace(/^﻿/, "")).codigoDoTablet || "";
  } catch {
    // o servidor cria o código na primeira vez que roda
  }
  console.log("Avisos do Claude Code ligados em " + arquivo);
  console.log("Abra uma conversa nova no Claude Code para valer.");
  console.log(
    codigo
      ? "Codigo do tablet: " + codigo + "  (no tablet: ajustes do mordomo, campo Codigo do tablet)"
      : "Reinicie o servidor do mordomo e rode este arquivo de novo para ver o codigo do tablet."
  );
}
