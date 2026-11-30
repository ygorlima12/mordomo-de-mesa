// Ponte com o Claude Code. Os hooks do Claude Code (ferramentas/claude-code.mjs) avisam quando
// uma resposta termina ou quando ele espera você, e mandam as perguntas e os pedidos de permissão
// para serem respondidos no tablet.
//
// Quem responde: se o tablet pareado está ligado e você não mexe no computador há um tempo, o
// pedido espera no tablet. Se você voltar para o computador (mexer no mouse ou no teclado), ou se
// tocar em "Responder no computador", o pedido é liberado e aparece normalmente no Claude Code.
import { randomUUID } from "node:crypto";

const ESPERA_MAX = 9 * 60000; // depois disso o pedido volta para o computador
const TABLET_ATIVO = 15000; // o tablet pergunta pelo estado a cada 2,5 s
const LONGE_DO_PC = 45; // segundos sem mexer no computador para o pedido ir ao tablet
const SESSAO_VALE = 12 * 3600000;

const nomeDoProjeto = (cwd) =>
  String(cwd || "")
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop()
    .slice(0, 40) || "Claude Code";

const texto = (v, max) => (typeof v === "string" ? v : "").replace(/\s+/g, " ").trim().slice(0, max);

/** A primeira frase da resposta, sem marcações de Markdown, para caber numa linha. */
function resumir(mensagem) {
  const linhas = String(mensagem || "").replace(/```[\s\S]*?```/g, " ").split(/\r?\n/);
  // títulos ("## Pronto") só repetem o assunto: ficam de fora quando há texto depois
  const corpo = linhas.filter((l) => !/^\s*#/.test(l));
  const limpo = (corpo.join(" ").trim() ? corpo : linhas)
    .join(" ")
    .replace(/[#*_`>|]/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  const frase = /^(.{12,160}?[.!?])(\s|$)/.exec(limpo);
  return (frase ? frase[1] : limpo.slice(0, 160)).trim();
}

const ACOES = {
  Bash: "rodar um comando",
  PowerShell: "rodar um comando",
  Edit: "editar um arquivo",
  MultiEdit: "editar um arquivo",
  Write: "criar um arquivo",
  NotebookEdit: "editar um notebook",
  WebFetch: "abrir uma página",
  WebSearch: "pesquisar na web",
};

function descrever(ferramenta, entrada) {
  const e = entrada && typeof entrada === "object" ? entrada : {};
  if (typeof e.command === "string") return { detalhe: e.command.slice(0, 1200), descricao: texto(e.description, 200) };
  if (typeof e.file_path === "string") return { detalhe: e.file_path.slice(0, 300), descricao: "" };
  if (typeof e.url === "string") return { detalhe: e.url.slice(0, 300), descricao: texto(e.prompt, 200) };
  if (typeof e.query === "string") return { detalhe: e.query.slice(0, 300), descricao: "" };
  let json = "";
  try {
    json = JSON.stringify(e, null, 1);
  } catch {
    // entrada estranha: mostra só o nome da ferramenta
  }
  return { detalhe: json.slice(0, 800), descricao: "" };
}

function lerPerguntas(lista) {
  if (!Array.isArray(lista) || lista.length < 1 || lista.length > 4) return null;
  const perguntas = [];
  for (const p of lista) {
    if (!p || typeof p.question !== "string" || !Array.isArray(p.options) || p.options.length < 2) return null;
    const opcoes = p.options
      .filter((o) => o && typeof o.label === "string" && o.label.trim())
      .slice(0, 6)
      .map((o) => ({ label: o.label.slice(0, 120), description: texto(o.description, 240) }));
    if (opcoes.length < 2) return null;
    perguntas.push({
      question: p.question.slice(0, 400),
      header: texto(p.header, 30),
      options: opcoes,
      multiSelect: Boolean(p.multiSelect),
    });
  }
  return perguntas;
}

export function criarClaudeCode({ ocioso, registrar }) {
  const sessoes = new Map();
  const pedidos = new Map();
  let tabletVistoEm = 0;

  function sessao(d) {
    const id = texto(d.session_id, 80) || "sem-id";
    let s = sessoes.get(id);
    if (!s) {
      s = { id, projeto: nomeDoProjeto(d.cwd), estado: "trabalhando", resumo: "", desde: Date.now() };
      sessoes.set(id, s);
    }
    if (d.cwd) s.projeto = nomeDoProjeto(d.cwd);
    return s;
  }

  function mudar(s, estado, resumo) {
    s.estado = estado;
    s.resumo = resumo || "";
    s.desde = Date.now();
  }

  function limpar() {
    const lista = [...sessoes.values()].sort((a, b) => b.desde - a.desde);
    lista.forEach((s, i) => {
      if (i >= 8 || Date.now() - s.desde > SESSAO_VALE) sessoes.delete(s.id);
    });
  }

  // Só espera no tablet quando ele está ligado e você está longe do computador.
  function vaiParaOTablet() {
    if (Date.now() - tabletVistoEm > TABLET_ATIVO) return false;
    const o = ocioso();
    return o !== null && o >= LONGE_DO_PC;
  }

  function montar(d) {
    const ferramenta = texto(d.tool_name, 80);
    const entrada = d.tool_input && typeof d.tool_input === "object" ? d.tool_input : {};
    if (d.evento === "pergunta") {
      if (ferramenta === "AskUserQuestion") {
        const perguntas = lerPerguntas(entrada.questions);
        return perguntas ? { tipo: "pergunta", perguntas, entrada } : null;
      }
      if (ferramenta === "ExitPlanMode") {
        return { tipo: "plano", texto: String(entrada.plan || "").slice(0, 6000), entrada };
      }
      return null;
    }
    if (d.evento === "permissao") {
      // essas duas já passam pelo hook de pergunta
      if (!ferramenta || ferramenta === "AskUserQuestion" || ferramenta === "ExitPlanMode") return null;
      const acao = ACOES[ferramenta] || (ferramenta.startsWith("mcp__") ? "usar " + ferramenta.split("__").slice(1).join(" ") : "usar " + ferramenta);
      return { tipo: "permissao", ferramenta, acao, ...descrever(ferramenta, entrada) };
    }
    return null;
  }

  function saida(p, corpo) {
    const acao = corpo && corpo.acao;
    if (p.tipo === "permissao") {
      if (acao === "permitir") return { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } };
      if (acao === "negar")
        return {
          hookSpecificOutput: {
            hookEventName: "PermissionRequest",
            decision: { behavior: "deny", message: "Negado no tablet do mordomo." },
          },
        };
      return null;
    }
    if (p.tipo === "plano") {
      if (acao === "permitir")
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: p.entrada } };
      if (acao === "negar")
        return {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: "O plano foi recusado no tablet do mordomo. Pergunte o que mudar antes de seguir.",
          },
        };
      return null;
    }
    // pergunta: cada resposta tem que ser uma das opções oferecidas
    if (acao !== "responder" || !corpo.respostas || typeof corpo.respostas !== "object") return null;
    const answers = {};
    for (const q of p.perguntas) {
      const dada = corpo.respostas[q.question];
      const escolhidas = (Array.isArray(dada) ? dada : [dada]).filter((r) => q.options.some((o) => o.label === r));
      if (!escolhidas.length || (!q.multiSelect && escolhidas.length > 1)) return null;
      answers[q.question] = escolhidas.join(", ");
    }
    return {
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { ...p.entrada, answers } },
    };
  }

  return {
    /** Avisos que não esperam resposta: começou, terminou, está esperando. */
    evento(d) {
      const s = sessao(d);
      if (d.evento === "prompt") mudar(s, "trabalhando");
      else if (d.evento === "fim") mudar(s, "terminou", resumir(d.last_assistant_message));
      else if (d.evento === "aviso") {
        const tipo = texto(d.notification_type, 40);
        if (tipo === "permission_prompt" || tipo === "elicitation_dialog") mudar(s, "no-computador", texto(d.message, 160));
        else if (tipo === "idle_prompt" && s.estado !== "terminou") mudar(s, "esperando", texto(d.message, 160));
      } else return false;
      limpar();
      return true;
    },

    /**
     * Pergunta ou permissão: devolve uma promessa com a saída do hook. Um objeto vazio quer dizer
     * "responda no computador"; null quer dizer que o pedido foi cancelado.
     */
    pedir(d) {
      const s = sessao(d);
      const base = montar(d);
      if (!base || !vaiParaOTablet()) {
        if (base) mudar(s, "no-computador");
        return { promessa: Promise.resolve({}), cancelar() {} };
      }
      const p = { id: randomUUID(), projeto: s.projeto, sessao: s.id, criadoEm: Date.now(), ...base };
      mudar(s, p.tipo === "permissao" ? "permissao" : "pergunta");
      let resolver;
      const promessa = new Promise((r) => (resolver = r));
      // o tempo parado só cresce; se diminuiu, alguém mexeu no computador e o pedido aparece lá
      let antes = ocioso();
      const relogio = setInterval(() => {
        const o = ocioso();
        if (Date.now() - p.criadoEm > ESPERA_MAX || (o !== null && antes !== null && o < antes)) p.fechar({}, "no-computador");
        antes = o;
      }, 1000);
      p.fechar = (resultado, estado) => {
        if (!pedidos.has(p.id)) return;
        clearInterval(relogio);
        pedidos.delete(p.id);
        if (estado) mudar(s, estado);
        resolver(resultado);
      };
      pedidos.set(p.id, p);
      registrar("claude code: pedido de " + p.tipo + " em " + p.projeto + " foi para o tablet");
      return { promessa, cancelar: () => p.fechar(null, "trabalhando") };
    },

    /** A resposta que veio do tablet. */
    responder(id, corpo) {
      const p = pedidos.get(id);
      if (!p) return false;
      if (corpo && corpo.acao === "pc") {
        p.fechar({}, "no-computador");
        return true;
      }
      const resultado = saida(p, corpo);
      if (!resultado) return false;
      p.fechar(resultado, corpo.acao === "negar" ? "terminou" : "trabalhando");
      return true;
    },

    /** O que o tablet pareado vê. Também conta como sinal de que o tablet está ligado. */
    estado() {
      tabletVistoEm = Date.now();
      limpar();
      return {
        sessoes: [...sessoes.values()]
          .sort((a, b) => b.desde - a.desde)
          .slice(0, 4)
          .map(({ id, projeto, estado, resumo, desde }) => ({ id, projeto, estado, resumo, desde })),
        pedidos: [...pedidos.values()]
          .sort((a, b) => a.criadoEm - b.criadoEm)
          .map(({ entrada, fechar, sessao, ...resto }) => resto),
      };
    },
  };
}
