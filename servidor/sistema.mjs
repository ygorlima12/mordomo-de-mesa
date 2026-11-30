// Volume do Windows e bateria de aparelhos Bluetooth (fones, mouse, teclado).
// Um script PowerShell fica rodando, envia o estado a cada 2 segundos e recebe comandos
// pela entrada padrão, sem abrir um processo novo a cada toque.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../windows/sistema.ps1", import.meta.url));
const PASSO = 5;

// MORDOMO_TESTE_SISTEMA aponta para um script Node que imita o monitor (só para testes).
const teste = process.env.MORDOMO_TESTE_SISTEMA;
const disponivel = process.platform === "win32" || Boolean(teste);

function iniciar() {
  if (teste) return spawn(process.execPath, [teste]);
  return spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script], {
    windowsHide: true,
  });
}

function limparDispositivos(lista) {
  const itens = Array.isArray(lista) ? lista : lista && typeof lista === "object" ? [lista] : [];
  return itens
    .filter((d) => d && typeof d.nome === "string" && Number.isFinite(Number(d.bateria)))
    // "Galaxy Buds Live (7257)": o código entre parênteses só ocupa espaço na tela
    .map((d) => ({ nome: d.nome.replace(/\s*\([0-9A-F]{4}\)$/i, "").slice(0, 40), bateria: Math.max(0, Math.min(100, Math.round(Number(d.bateria)))) }))
    .slice(0, 8);
}

export function criarSistema({ registrar }) {
  let som = null;
  let microfone = null;
  let dispositivos = [];
  let ocioso = null; // segundos desde o último toque no mouse ou no teclado do computador
  let ultimoToque = null; // quando foi esse toque (ms); só anda para a frente
  let emUso = { microfone: false, camera: false }; // algum app usando câmera ou microfone
  let processo = null;
  let falhas = 0;

  function monitorar() {
    processo = iniciar();
    let erros = "";
    processo.stderr.on("data", (d) => {
      if (erros.length < 2000) erros += d;
    });
    processo.stdin.on("error", () => {});
    createInterface({ input: processo.stdout }).on("line", (linha) => {
      try {
        const m = JSON.parse(linha);
        falhas = 0;
        som =
          m.som && Number.isFinite(Number(m.som.volume))
            ? { volume: Math.max(0, Math.min(100, Math.round(Number(m.som.volume)))), mudo: Boolean(m.som.mudo) }
            : null;
        dispositivos = limparDispositivos(m.dispositivos);
        microfone = m.microfone && typeof m.microfone === "object" ? { mudo: Boolean(m.microfone.mudo) } : null;
        ocioso = Number.isFinite(Number(m.ocioso)) && Number(m.ocioso) >= 0 ? Math.round(Number(m.ocioso)) : null;
        if (ocioso !== null) ultimoToque = Math.max(ultimoToque || 0, Date.now() - ocioso * 1000);
        emUso = {
          microfone: Boolean(m.emUso && m.emUso.microfone),
          camera: Boolean(m.emUso && m.emUso.camera),
          apps: [...new Set((m.emUso && Array.isArray(m.emUso.apps) ? m.emUso.apps : m.emUso && m.emUso.apps ? [m.emUso.apps] : []).map((x) => String(x).slice(0, 40)))].slice(0, 3),
        };
      } catch {
        // linha que não é JSON: ignora
      }
    });
    processo.on("error", (e) => registrar("sistema: nao consegui iniciar o monitor (" + e.message + ")"));
    processo.on("close", (codigo) => {
      processo = null;
      som = null;
      microfone = null;
      dispositivos = [];
      ocioso = null;
      emUso = { microfone: false, camera: false };
      falhas++;
      registrar("sistema: monitor encerrou (codigo " + codigo + ") " + erros.trim().slice(0, 600));
      if (falhas <= 5) setTimeout(monitorar, 15000 * falhas).unref();
    });
  }

  if (disponivel) monitorar();

  function enviar(linha) {
    if (!processo || !processo.stdin.writable) return false;
    processo.stdin.write(linha + "\n");
    return true;
  }

  return {
    estado: () => ({ som, microfone, dispositivos, ocioso }),
    /** Para a presença: último toque no computador e câmera ou microfone em uso. */
    atividade: () => ({ ultimoToque: ocioso === null ? null : ultimoToque, emUso }),
    /** Liga ou desliga o microfone padrão do Windows. */
    alternarMicrofone() {
      if (!microfone || !enviar("microfone")) return false;
      microfone = { mudo: !microfone.mudo };
      return true;
    },
    /** Define o volume exato (arraste da barra). Mexer no volume religa o som, como no Windows. */
    definir(valor) {
      if (!som || !Number.isFinite(valor)) return false;
      const alvo = Math.max(0, Math.min(100, Math.round(valor)));
      if (!enviar("volume " + alvo)) return false;
      const religar = som.mudo && alvo > 0 && enviar("mudo");
      som = { volume: alvo, mudo: religar ? false : som.mudo };
      return true;
    },
    comandar(acao) {
      if (!som) return false;
      if (acao === "mudo") {
        if (!enviar("mudo")) return false;
        som = { ...som, mudo: !som.mudo };
        return true;
      }
      if (acao === "mais" || acao === "menos") {
        const alvo = Math.max(0, Math.min(100, som.volume + (acao === "mais" ? PASSO : -PASSO)));
        if (!enviar("volume " + alvo)) return false;
        // aumentar com o som desligado religa o som, como as teclas de volume do Windows
        const religar = acao === "mais" && som.mudo && enviar("mudo");
        // ajusta na hora, para toques seguidos somarem certo antes da próxima leitura
        som = { volume: alvo, mudo: religar ? false : som.mudo };
        return true;
      }
      return false;
    },
  };
}
