// Ações no computador: abrir reunião, site ou pasta, bloquear a tela, recorte de tela e
// disparar um fluxo (webhook, por exemplo do n8n). Nada roda por linha de comando livre:
// só o que está no código ou no mordomo.config.json.
import { spawn } from "node:child_process";
import { appendFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

// MORDOMO_TESTE_ACOES aponta para um arquivo onde as ações são anotadas em vez de executadas.
const teste = process.env.MORDOMO_TESTE_ACOES;

function rodar(programa, argumentos) {
  if (teste) {
    appendFileSync(teste, [programa, ...argumentos].join(" ") + "\n");
    return true;
  }
  if (process.platform !== "win32") return false;
  const p = spawn(programa, argumentos, { detached: true, stdio: "ignore", windowsHide: true });
  p.on("error", () => {});
  p.unref();
  return true;
}

export const ehSite = (texto) => /^https?:\/\/[^\s"]+$/i.test(String(texto || "").trim());

export function abrirSite(url) {
  if (!ehSite(url)) return false;
  return rodar("rundll32.exe", ["url.dll,FileProtocolHandler", url.trim()]);
}

// Só pastas que existem (um programa ou arquivo aqui não abre).
function ehPasta(caminho) {
  try {
    return statSync(caminho).isDirectory();
  } catch {
    return false;
  }
}

// Link para abrir no navegador ou no app dono do endereço (ex.: spotify:playlist:...).
export const ehLink = (texto) => ehSite(texto) || /^spotify:[a-z0-9:]+$/i.test(String(texto || "").trim());

export function abrirLink(url) {
  if (!ehLink(url)) return false;
  return rodar("rundll32.exe", ["url.dll,FileProtocolHandler", url.trim()]);
}

/** Um programa escolhido por você no mordomo.config.json (passo "programa" de um atalho). */
export function abrirPrograma(caminho, argumentos) {
  const c = String(caminho || "").trim();
  let existe = false;
  try {
    existe = statSync(c).isFile();
  } catch {
    // não existe
  }
  if (!existe || !/\.exe$/i.test(c)) return false;
  return rodar(c.replace(/\//g, "\\"), argumentos);
}

export function abrirPasta(caminho) {
  const c = String(caminho || "").trim();
  if (!c || !ehPasta(c)) return false;
  return rodar("explorer.exe", [c.replace(/\//g, "\\")]);
}

export const bloquear = () => rodar("rundll32.exe", ["user32.dll,LockWorkStation"]);
export const recorte = () => rodar("explorer.exe", ["ms-screenclip:"]);

export async function dispararFluxo(url, registrar) {
  if (!ehSite(url)) return false;
  if (teste) {
    appendFileSync(teste, "webhook " + url + "\n");
    return true;
  }
  try {
    const controle = new AbortController();
    const tempo = setTimeout(() => controle.abort(), 10000);
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origem: "mordomo", quando: new Date().toISOString() }),
      signal: controle.signal,
    });
    clearTimeout(tempo);
    if (!r.ok) registrar("atalho: o fluxo respondeu " + r.status);
    return r.ok;
  } catch (e) {
    registrar("atalho: nao consegui disparar o fluxo (" + (e && e.message ? e.message : e) + ")");
    return false;
  }
}

// Nova reunião no Meet: abre meet.new no navegador e devolve o link já copiado no computador.
const scriptReuniao = fileURLToPath(new URL("../windows/reuniao.ps1", import.meta.url));
let criandoReuniao = false;

export function novaReuniao(navegador, registrar) {
  if (criandoReuniao) return Promise.resolve({ ok: false });
  if (teste) {
    appendFileSync(teste, "nova-reuniao " + (navegador || "") + "\n");
    return new Promise((r) => setTimeout(() => r({ ok: true, link: "https://meet.google.com/abc-defg-hij" }), 800));
  }
  if (process.platform !== "win32") return Promise.resolve({ ok: false });
  criandoReuniao = true;
  return new Promise((resolve) => {
    const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-STA", "-File", scriptReuniao];
    if (navegador) args.push("-Navegador", navegador);
    const p = spawn("powershell.exe", args, { windowsHide: true });
    let saida = "";
    p.stdout.on("data", (d) => (saida += d));
    p.stderr.on("data", () => {});
    const tempo = setTimeout(() => p.kill(), 60000);
    const fim = (codigo) => {
      clearTimeout(tempo);
      criandoReuniao = false;
      let r = {};
      try {
        r = JSON.parse(saida.trim().split(/\r?\n/).pop() || "{}");
      } catch {
        // saída estranha
      }
      if (typeof r.link === "string" && /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(r.link)) {
        registrar("reuniao: sala criada pelo " + (r.jeito === "teclado" ? "teclado" : "titulo da janela"));
        resolve({ ok: true, link: r.link });
      } else {
        registrar("reuniao: nao consegui criar a sala (" + (r.erro || "codigo " + codigo) + ")");
        resolve({ ok: false });
      }
    };
    p.on("error", () => fim(-1));
    p.on("close", fim);
  });
}

// Links de reunião que o mordomo reconhece nos compromissos.
const REUNIAO = /https:\/\/(?:meet\.google\.com\/[a-z0-9-]+|(?:[\w-]+\.)?zoom\.us\/(?:j|my|w)\/[^\s"<>\\]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s"<>\\]+|teams\.live\.com\/meet\/[^\s"<>\\]+|[\w-]+\.webex\.com\/[^\s"<>\\]+)/i;

export function linkDeReuniao(...textos) {
  for (const t of textos) {
    const m = REUNIAO.exec(String(t || "").replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1"));
    if (m) return m[0].replace(/[).,;]+$/, "");
  }
  return "";
}
