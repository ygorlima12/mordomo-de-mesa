// Servidor do mordomo: entrega o app (pasta dist) para o tablet na rede de casa e
// informa o que acontece neste computador (processador, memória, música e agenda).
// Sem dependências. Uso: node server.mjs  (porta padrão 4173; mude com PORT=xxxx)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { networkInterfaces } from "node:os";
import { criarPc } from "./servidor/pc.mjs";
import { criarMidia } from "./servidor/midia.mjs";
import { criarAgenda } from "./servidor/agenda.mjs";
import { criarClaude } from "./servidor/claude.mjs";
import { criarSistema } from "./servidor/sistema.mjs";
import { criarClaudeCode } from "./servidor/claudecode.mjs";
import { randomInt } from "node:crypto";
import { abrirLink, abrirPasta, abrirPrograma, abrirSite, bloquear, dispararFluxo, ehLink, ehSite, novaReuniao, recorte } from "./servidor/acoes.mjs";
import { criarPresenca } from "./servidor/presenca.mjs";

const pasta = fileURLToPath(new URL(".", import.meta.url));
const root = join(pasta, "dist");
const port = Number(process.env.PORT) || 4173;
const arquivoLog = join(pasta, "mordomo.log");
const arquivoConfig = join(pasta, "mordomo.config.json");
const arquivoClaude = join(pasta, "mordomo.claude.json");

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

if (!existsSync(join(root, "index.html"))) {
  console.error("Pasta dist nao encontrada. Rode antes: npm run build");
  process.exit(1);
}

// ---------- registro de problemas (mordomo.log) ----------

try {
  if (existsSync(arquivoLog) && statSync(arquivoLog).size > 200000) writeFileSync(arquivoLog, "");
} catch {
  // sem permissão para mexer no log: segue sem ele
}

function registrar(mensagem) {
  const linha = new Date().toISOString() + " " + mensagem;
  console.log(linha);
  try {
    appendFileSync(arquivoLog, linha + "\n");
  } catch {
    // idem
  }
}

// ---------- configuração (mordomo.config.json) ----------

if (!existsSync(arquivoConfig)) {
  try {
    writeFileSync(arquivoConfig, JSON.stringify({ agendas: [] }, null, 2) + "\n");
  } catch {
    // sem o arquivo, a agenda só fica desligada
  }
}

function lerConfig() {
  return JSON.parse(readFileSync(arquivoConfig, "utf8").replace(/^\uFEFF/, ""));
}

// Código do tablet: só quem digitou este código nos ajustes do mordomo vê e responde os pedidos
// do Claude Code. Na primeira vez o servidor cria um e grava em "codigoDoTablet".
function garantirCodigo() {
  try {
    const config = lerConfig();
    if (/^\d{6}$/.test(String(config.codigoDoTablet || ""))) return;
    config.codigoDoTablet = String(randomInt(0, 1000000)).padStart(6, "0");
    writeFileSync(arquivoConfig, JSON.stringify(config, null, 2) + "\n");
    registrar("claude code: codigo do tablet criado em mordomo.config.json");
  } catch {
    // arquivo inválido: os pedidos do Claude Code ficam só no computador
  }
}
garantirCodigo();

// Errou o código muitas vezes: recusa qualquer código por 10 minutos.
const errosDeCodigo = [];
function codigoValido(req) {
  const dado = String(req.headers["x-mordomo-codigo"] || "");
  if (!dado) return false;
  const agora = Date.now();
  while (errosDeCodigo.length && agora - errosDeCodigo[0] > 600000) errosDeCodigo.shift();
  if (errosDeCodigo.length >= 20) return false;
  let certo = "";
  try {
    certo = String(lerConfig().codigoDoTablet || "");
  } catch {
    // sem arquivo
  }
  if (certo && dado === certo) return true;
  errosDeCodigo.push(agora);
  if (errosDeCodigo.length === 20) registrar("claude code: muitos codigos errados, respostas bloqueadas por 10 minutos");
  return false;
}

const doProprioPc = (req) => {
  const de = String(req.socket.remoteAddress || "");
  return de === "127.0.0.1" || de === "::1" || de === "::ffff:127.0.0.1";
};

function lerCorpo(req, limite) {
  return new Promise((resolve) => {
    let corpo = "";
    req.setEncoding("utf8");
    req.on("data", (pedaco) => {
      corpo += pedaco;
      if (corpo.length > limite) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(corpo));
      } catch {
        resolve(null);
      }
    });
    req.on("error", () => resolve(null));
  });
}

// Quantos dias de agenda mostrar, contando hoje ("diasDeAgenda" no arquivo; padrão 14).
function diasDaAgenda() {
  try {
    const dias = Math.round(Number(lerConfig().diasDeAgenda));
    return dias >= 1 && dias <= 60 ? dias : 14;
  } catch {
    return 14;
  }
}

// Atalhos fixos do mordomo, seguidos dos que você escreve em "atalhos" no arquivo de configuração:
//   { "nome": "Projetos", "abrir": "C:/caminho/da/pasta" }       abre uma pasta
//   { "nome": "n8n", "abrir": "https://..." }                     abre um site
//   { "nome": "Relatório", "fluxo": "https://.../webhook/..." }   dispara um fluxo (POST)
// "navegador" no arquivo de configuração escolhe onde abrir a nova reunião (padrão: o Zen, se achar,
// senão o navegador padrão do Windows).
const ATALHOS_FIXOS = [
  { nome: "Nova reunião", tipo: "reuniao" },
  { nome: "Bloquear o computador", tipo: "bloquear" },
  { nome: "Recorte de tela", tipo: "recorte" },
];

function atalhos() {
  let lista = [];
  try {
    const config = lerConfig();
    lista = Array.isArray(config.atalhos) ? config.atalhos : [];
  } catch {
    // sem arquivo ou arquivo inválido: só os fixos
  }
  const meus = lista
    .filter((a) => a && typeof a.nome === "string" && a.nome.trim())
    .map((a) => {
      if (Array.isArray(a.passos)) {
        const passos = a.passos.map(lerPasso).filter(Boolean).slice(0, 12);
        return passos.length ? { nome: a.nome.trim().slice(0, 30), tipo: "passos", passos } : null;
      }
      if (typeof a.fluxo === "string" && ehSite(a.fluxo)) return { nome: a.nome.trim().slice(0, 30), tipo: "fluxo", alvo: a.fluxo.trim() };
      if (typeof a.abrir === "string" && ehSite(a.abrir)) return { nome: a.nome.trim().slice(0, 30), tipo: "site", alvo: a.abrir.trim() };
      if (typeof a.abrir === "string" && a.abrir.trim()) return { nome: a.nome.trim().slice(0, 30), tipo: "pasta", alvo: a.abrir.trim() };
      return null;
    })
    .filter(Boolean)
    .slice(0, 16);
  return [...ATALHOS_FIXOS, ...meus];
}

function navegador() {
  try {
    const n = lerConfig().navegador;
    return typeof n === "string" && /\.exe$/i.test(n.trim()) ? n.trim() : "";
  } catch {
    return "";
  }
}

// Um passo de um atalho de vários passos. Só o que está aqui pode ser feito.
function lerPasso(p) {
  if (!p || typeof p !== "object") return null;
  const texto = (v) => (typeof v === "string" ? v.trim() : "");
  if (texto(p.abrir)) return ehLink(p.abrir) ? { acao: "link", alvo: texto(p.abrir) } : { acao: "pasta", alvo: texto(p.abrir) };
  if (texto(p.fluxo) && ehSite(p.fluxo)) return { acao: "fluxo", alvo: texto(p.fluxo) };
  if (texto(p.programa))
    return {
      acao: "programa",
      alvo: texto(p.programa),
      argumentos: Array.isArray(p.argumentos) ? p.argumentos.filter((x) => typeof x === "string").slice(0, 8) : [],
    };
  if (p.musica === "pausar" || p.musica === "tocar") return { acao: "musica", valor: p.musica };
  if (p.microfone === "ligar" || p.microfone === "desligar") return { acao: "microfone", valor: p.microfone };
  if (p.reuniao === "proxima" || p.reuniao === "nova") return { acao: "reuniao", valor: p.reuniao };
  if (p.bloquear === true) return { acao: "bloquear" };
  if (p.recorte === true) return { acao: "recorte" };
  if (Number.isFinite(Number(p.esperar))) return { acao: "esperar", segundos: Math.max(0.2, Math.min(30, Number(p.esperar))) };
  return null;
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function executarPasso(p) {
  if (p.acao === "link") return abrirLink(p.alvo);
  if (p.acao === "pasta") return abrirPasta(p.alvo);
  if (p.acao === "programa") return abrirPrograma(p.alvo, p.argumentos);
  if (p.acao === "fluxo") return dispararFluxo(p.alvo, registrar);
  if (p.acao === "bloquear") return bloquear();
  if (p.acao === "recorte") return recorte();
  if (p.acao === "esperar") {
    await pausa(p.segundos * 1000);
    return true;
  }
  if (p.acao === "musica") {
    const m = midia.estado();
    if (!m) return p.valor === "pausar";
    if (m.tocando === (p.valor === "tocar")) return true;
    return midia.comandar("alternar");
  }
  if (p.acao === "microfone") {
    const mic = sistema.estado().microfone;
    if (!mic) return false;
    if (mic.mudo === (p.valor === "desligar")) return true;
    return sistema.alternarMicrofone();
  }
  if (p.acao === "reuniao" && p.valor === "nova") {
    const r = await novaReuniao(navegador(), registrar);
    if (r.ok) ultimaReuniao = { link: r.link, em: Date.now() };
    return r.ok;
  }
  if (p.acao === "reuniao") {
    // a reunião com link em andamento ou que começa nos próximos 30 minutos
    const agora = Date.now();
    const c = agenda.estado().proximos.filter((e) => e.link && e.fim > agora && e.inicio - agora < 30 * 60000)[0];
    return Boolean(c) && abrirSite(c.link);
  }
  return false;
}

// Devolve true/false, ou { ok, link } para a nova reunião.
async function executarAtalho(indice) {
  const a = atalhos()[indice];
  if (!a) return false;
  if (a.tipo === "reuniao") {
    const r = await novaReuniao(navegador(), registrar);
    if (r.ok) ultimaReuniao = { link: r.link, em: Date.now() };
    return r;
  }
  if (a.tipo === "bloquear") return bloquear();
  if (a.tipo === "recorte") return recorte();
  if (a.tipo === "site") return abrirSite(a.alvo);
  if (a.tipo === "pasta") {
    const ok = abrirPasta(a.alvo);
    if (!ok) registrar('atalho: a pasta de "' + a.nome + '" nao existe');
    return ok;
  }
  if (a.tipo === "fluxo") return dispararFluxo(a.alvo, registrar);
  if (a.tipo === "passos") {
    // um passo que falha não para os outros; o mordomo anota qual foi
    let tudoCerto = true;
    for (const [i, p] of a.passos.entries()) {
      let ok = false;
      try {
        ok = await executarPasso(p);
      } catch {
        ok = false;
      }
      if (!ok) {
        tudoCerto = false;
        registrar(`atalho: "${a.nome}", passo ${i + 1} (${p.acao}) nao deu certo`);
      }
      if (p.acao !== "esperar") await pausa(400);
    }
    return tudoCerto;
  }
  return false;
}

// A última sala criada pelo atalho, para o tablet mostrar o link.
let ultimaReuniao = null;

function enderecosDaAgenda() {
  try {
    const config = lerConfig();
    const lista = Array.isArray(config.agendas) ? config.agendas : [];
    return lista.filter((e) => typeof e === "string" && /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:\/])/i.test(e.trim())).map((e) => e.trim());
  } catch (e) {
    registrar("config: nao consegui ler mordomo.config.json (" + e.message + ")");
    return [];
  }
}

const pc = criarPc({ registrar });
const midia = criarMidia({ registrar });
const claude = criarClaude({ arquivo: arquivoClaude, registrar });
const sistema = criarSistema({ registrar });
const agenda = criarAgenda({ lerEnderecos: enderecosDaAgenda, lerDias: diasDaAgenda, registrar });
const claudeCode = criarClaudeCode({ ocioso: () => sistema.estado().ocioso, registrar });

// Presença: minutos sem sinal para considerar que você saiu ("ausenteMin") e o mínimo para contar
// uma pausa ("pausaMin"), em "presenca" no arquivo de configuração. "modoReuniao": false desliga
// a pausa automática da música durante chamadas.
function ajustesDePresenca() {
  let c = {};
  try {
    c = lerConfig().presenca || {};
  } catch {
    // padrão
  }
  const minutos = (v, padrao) => (Number.isFinite(Number(v)) && Number(v) >= 0.05 && Number(v) <= 120 ? Number(v) : padrao);
  return { ausenteMin: minutos(c.ausenteMin, 5), pausaMin: minutos(c.pausaMin, 3), modoReuniao: c.modoReuniao !== false };
}
const presenca = criarPresenca({ sistema, midia, lerAjustes: ajustesDePresenca, registrar });

// ---------- API ----------

// Só aceita chamadas vindas do próprio mordomo (mesmo endereço), não de outros sites.
function origemPermitida(req) {
  const origem = req.headers.origin;
  if (!origem) return true;
  try {
    return new URL(origem).hostname === String(req.headers.host || "").replace(/:\d+$/, "");
  } catch {
    return false;
  }
}

function responderApi(req, res, path) {
  const cabecalhos = { "Cache-Control": "no-store" };
  if (req.headers.origin && origemPermitida(req)) {
    cabecalhos["Access-Control-Allow-Origin"] = req.headers.origin;
    cabecalhos["Vary"] = "Origin";
  }
  if (!origemPermitida(req)) {
    res.writeHead(403, cabecalhos).end();
    return;
  }
  if (req.method === "GET" && path === "/api/estado") {
    cabecalhos["Content-Type"] = "application/json; charset=utf-8";
    const pareado = codigoValido(req);
    res.writeHead(200, cabecalhos);
    res.end(
      JSON.stringify({
        pareado,
        claudeCode: pareado ? claudeCode.estado() : null,
        agora: Date.now(),
        pc: pc.estado(),
        midia: midia.estado(),
        agenda: agenda.estado(),
        claude: claude.estado(),
        ultimaReuniao,
        presenca: presenca.estado(),
        ...sistema.estado(),
        // para a tela só vão o nome e o tipo; endereços e caminhos ficam aqui
        atalhos: atalhos().map((a) => ({ nome: a.nome, tipo: a.tipo })),
      })
    );
    return;
  }
  if (req.method === "POST" && path === "/api/microfone") {
    req.resume();
    res.writeHead(sistema.alternarMicrofone() ? 204 : 409, cabecalhos).end();
    return;
  }
  // Entrar na reunião: só abre o link que está no próprio compromisso da agenda.
  const reuniao = /^\/api\/reuniao\/(\d{10,15})$/.exec(path);
  if (req.method === "POST" && reuniao) {
    req.resume();
    const c = agenda.estado().proximos.filter((e) => e.inicio === Number(reuniao[1]) && e.link)[0];
    res.writeHead(c && abrirSite(c.link) ? 204 : 409, cabecalhos).end();
    return;
  }
  const atalho = /^\/api\/atalho\/(\d{1,2})$/.exec(path);
  if (req.method === "POST" && atalho) {
    req.resume();
    executarAtalho(Number(atalho[1])).then(
      (r) => {
        if (r && typeof r === "object") {
          if (!r.ok) return res.writeHead(409, cabecalhos).end();
          cabecalhos["Content-Type"] = "application/json; charset=utf-8";
          return res.writeHead(200, cabecalhos).end(JSON.stringify({ link: r.link }));
        }
        res.writeHead(r ? 204 : 409, cabecalhos).end();
      },
      () => res.writeHead(500, cabecalhos).end()
    );
    return;
  }
  const volume = /^\/api\/som\/volume\/(\d{1,3})$/.exec(path);
  if (req.method === "POST" && volume) {
    req.resume();
    res.writeHead(sistema.definir(Number(volume[1])) ? 204 : 409, cabecalhos).end();
    return;
  }
  const som = /^\/api\/som\/([a-z]+)$/.exec(path);
  if (req.method === "POST" && som) {
    req.resume();
    res.writeHead(sistema.comandar(som[1]) ? 204 : 409, cabecalhos).end();
    return;
  }
  // Claude Code: os hooks rodam neste computador e só daqui podem avisar ou pedir.
  if (req.method === "POST" && (path === "/api/claude-code/evento" || path === "/api/claude-code/pedido")) {
    if (!doProprioPc(req)) {
      req.resume();
      res.writeHead(403, cabecalhos).end();
      return;
    }
    lerCorpo(req, 300000).then((d) => {
      if (!d || typeof d !== "object") return res.writeHead(400, cabecalhos).end();
      if (path.endsWith("/evento")) return res.writeHead(claudeCode.evento(d) ? 204 : 400, cabecalhos).end();
      const { promessa, cancelar } = claudeCode.pedir(d);
      // o Claude Code desistiu (você respondeu no computador ou interrompeu): cancela no tablet
      res.on("close", () => {
        if (!res.writableEnded) cancelar();
      });
      promessa.then((saida) => {
        if (res.writableEnded || res.destroyed) return;
        cabecalhos["Content-Type"] = "application/json; charset=utf-8";
        res.writeHead(200, cabecalhos).end(JSON.stringify(saida || {}));
      });
    });
    return;
  }
  const resposta = /^\/api\/claude-code\/responder\/([0-9a-f-]{36})$/.exec(path);
  if (req.method === "POST" && resposta) {
    if (!codigoValido(req)) {
      req.resume();
      res.writeHead(403, cabecalhos).end();
      return;
    }
    lerCorpo(req, 20000).then((corpo) => {
      res.writeHead(corpo && claudeCode.responder(resposta[1], corpo) ? 204 : 409, cabecalhos).end();
    });
    return;
  }
  // Limites do Claude: só o script da linha de status, neste mesmo computador, pode enviar.
  if (req.method === "POST" && path === "/api/claude") {
    const de = String(req.socket.remoteAddress || "");
    if (de !== "127.0.0.1" && de !== "::1" && de !== "::ffff:127.0.0.1") {
      req.resume();
      res.writeHead(403, cabecalhos).end();
      return;
    }
    let corpo = "";
    req.setEncoding("utf8");
    req.on("data", (pedaco) => {
      corpo += pedaco;
      if (corpo.length > 100000) req.destroy();
    });
    req.on("end", () => {
      let aceito = false;
      try {
        aceito = claude.receber(JSON.parse(corpo));
      } catch {
        // corpo inválido
      }
      res.writeHead(aceito ? 204 : 400, cabecalhos).end();
    });
    return;
  }
  const comando = /^\/api\/midia\/([a-z]+)$/.exec(path);
  if (req.method === "POST" && comando) {
    req.resume();
    res.writeHead(midia.comandar(comando[1]) ? 204 : 409, cabecalhos).end();
    return;
  }
  res.writeHead(404, cabecalhos).end();
}

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent((req.url || "/").split("?")[0]);
    if (path.startsWith("/api/")) {
      responderApi(req, res, path);
      return;
    }
    let file = normalize(join(root, path));
    // nada fora da pasta dist
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    if (path.endsWith("/") || !extname(file)) file = join(root, "index.html");
    const body = await readFile(file);
    const isAsset = file.includes(`${sep}assets${sep}`);
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
      // os arquivos em /assets têm hash no nome; o index.html sempre é buscado de novo
      "Cache-Control": isAsset ? "public, max-age=31536000, immutable" : "no-cache",
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Nao encontrado");
  }
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`A porta ${port} ja esta em uso. O mordomo provavelmente ja esta rodando.`);
    process.exit(0);
  }
  throw err;
});

server.listen(port, "0.0.0.0", () => {
  console.log("Mordomo no ar.");
  console.log(`  Neste computador: http://localhost:${port}`);
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === "IPv4" && !net.internal) console.log(`  No tablet:        http://${net.address}:${port}`);
    }
  }
});
