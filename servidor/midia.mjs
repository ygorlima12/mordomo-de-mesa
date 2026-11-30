// Música tocando no Windows (Spotify, navegador, etc.) e os comandos de tocar/pausar e pular.
// Usa um script PowerShell que conversa com os controles de mídia do sistema.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../windows/midia.ps1", import.meta.url));
const ACOES = ["alternar", "proxima", "anterior"];

// MORDOMO_TESTE_MIDIA aponta para um script Node que imita o monitor (só para testes).
const teste = process.env.MORDOMO_TESTE_MIDIA;
const disponivel = process.platform === "win32" || Boolean(teste);

function iniciar(acao) {
  if (teste) return spawn(process.execPath, [teste, acao]);
  return spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, acao],
    { windowsHide: true }
  );
}

function nomeDoApp(id) {
  if (!id) return "";
  let nome = String(id);
  if (nome.includes("!")) nome = nome.split("!").pop();
  nome = nome.replace(/\.exe$/i, "");
  const conhecidos = { chrome: "Chrome", msedge: "Edge", firefox: "Firefox", spotify: "Spotify", brave: "Brave", opera: "Opera", vlc: "VLC" };
  const chave = nome.toLowerCase();
  if (/^[0-9a-f]{8,}$/i.test(nome) || /^\{?[0-9a-f-]{20,}\}?$/i.test(nome)) return "";
  if (conhecidos[chave]) return conhecidos[chave];
  return /^[A-Za-z][\w .-]{1,24}$/.test(nome) ? nome : "";
}

export function criarMidia({ registrar }) {
  let atual = null;
  let comandoEmCurso = false;
  let falhas = 0;

  function monitorar() {
    const processo = iniciar("monitor");
    let erros = "";
    processo.stderr.on("data", (d) => {
      if (erros.length < 2000) erros += d;
    });
    createInterface({ input: processo.stdout }).on("line", (linha) => {
      try {
        const m = JSON.parse(linha);
        falhas = 0;
        atual = m.ativo
          ? { tocando: Boolean(m.tocando), titulo: String(m.titulo || ""), artista: String(m.artista || ""), app: nomeDoApp(m.app) }
          : null;
      } catch {
        // linha que não é JSON: ignora
      }
    });
    processo.on("error", (e) => registrar("midia: nao consegui iniciar o monitor (" + e.message + ")"));
    processo.on("close", (codigo) => {
      atual = null;
      falhas++;
      registrar("midia: monitor encerrou (codigo " + codigo + ") " + erros.trim().slice(0, 600));
      // tenta de novo com espera crescente; desiste depois de algumas falhas seguidas
      if (falhas <= 5) setTimeout(monitorar, 15000 * falhas).unref();
    });
  }

  if (disponivel) monitorar();

  return {
    estado: () => atual,
    comandar(acao) {
      if (!disponivel || !ACOES.includes(acao) || comandoEmCurso) return false;
      comandoEmCurso = true;
      const processo = iniciar(acao);
      const liberar = () => {
        comandoEmCurso = false;
      };
      processo.on("error", liberar);
      processo.on("close", liberar);
      processo.stdout.resume();
      processo.stderr.resume();
      return true;
    },
  };
}
