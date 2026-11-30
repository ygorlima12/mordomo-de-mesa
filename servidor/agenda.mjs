// Leitor de agenda no formato iCal (o "endereço secreto" do Google Agenda, por exemplo).
// Sem dependências. Cobre eventos simples, de dia inteiro e as recorrências mais comuns
// (diária, semanal, mensal e anual, com intervalo, fim, contagem e exceções).

import { linkDeReuniao } from "./acoes.mjs";

const DIA = 86400000;
const DIAS_SEMANA = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

// ---------- fusos ----------

const formatadores = new Map();

function zonaValida(zona) {
  if (!zona) return null;
  if (zona === "UTC") return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zona });
    return zona;
  } catch {
    return null; // fuso desconhecido: trata como horário deste computador
  }
}

function deslocamento(ms, zona) {
  let f = formatadores.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zona,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatadores.set(zona, f);
  }
  const p = {};
  for (const { type, value } of f.formatToParts(new Date(ms))) p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

// Converte um horário "de parede" (ano, mês, dia, hora...) em instante, conforme o fuso.
function instante(y, m, d, h, mi, s, zona) {
  if (!zona) return new Date(y, m - 1, d, h, mi, s).getTime();
  const chute = Date.UTC(y, m - 1, d, h, mi, s);
  if (zona === "UTC") return chute;
  const t = chute - deslocamento(chute, zona);
  return chute - deslocamento(t, zona);
}

// ---------- leitura do arquivo ----------

function lerLinha(linha) {
  let i = 0;
  let aspas = false;
  for (; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') aspas = !aspas;
    else if (c === ":" && !aspas) break;
  }
  if (i >= linha.length) return null;
  const partes = linha.slice(0, i).split(";");
  const params = {};
  for (const p of partes.slice(1)) {
    const k = p.indexOf("=");
    if (k > 0) params[p.slice(0, k).toUpperCase()] = p.slice(k + 1).replace(/^"|"$/g, "");
  }
  return { nome: partes[0].toUpperCase(), params, valor: linha.slice(i + 1).trim() };
}

function lerData(valor, params) {
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(valor);
  if (m) return { y: +m[1], m: +m[2], d: +m[3], h: 0, mi: 0, s: 0, zona: null, diaInteiro: true };
  m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(valor);
  if (!m) return null;
  const zona = m[7] ? "UTC" : zonaValida(params && params.TZID);
  return { y: +m[1], m: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +m[6], zona, diaInteiro: false };
}

const paraInstante = (w) => instante(w.y, w.m, w.d, w.h, w.mi, w.s, w.zona);

function lerDuracao(valor) {
  const m = /^(-?)P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(valor);
  if (!m) return 0;
  const ms = (+m[2] || 0) * 7 * DIA + (+m[3] || 0) * DIA + (+m[4] || 0) * 3600000 + (+m[5] || 0) * 60000 + (+m[6] || 0) * 1000;
  return m[1] ? 0 : ms;
}

const limparTexto = (t) =>
  t.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").replace(/\s+/g, " ").trim();

function lerEventos(texto) {
  const linhas = texto.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const eventos = [];
  let ev = null;
  let aninhado = 0; // VALARM e outros blocos dentro do evento são ignorados
  for (const bruta of linhas) {
    const l = lerLinha(bruta);
    if (!l) continue;
    if (l.nome === "BEGIN") {
      if (l.valor.toUpperCase() === "VEVENT" && !ev) ev = { exdatas: [] };
      else if (ev) aninhado++;
      continue;
    }
    if (l.nome === "END") {
      if (ev && aninhado > 0) aninhado--;
      else if (ev && l.valor.toUpperCase() === "VEVENT") {
        if (ev.inicio) eventos.push(ev);
        ev = null;
      }
      continue;
    }
    if (!ev || aninhado > 0) continue;
    if (l.nome === "SUMMARY") ev.titulo = limparTexto(l.valor);
    else if (l.nome === "LOCATION") ev.local = limparTexto(l.valor);
    else if (l.nome === "DESCRIPTION") ev.descricao = (ev.descricao || "") + " " + l.valor;
    else if (l.nome === "X-GOOGLE-CONFERENCE" || l.nome === "URL" || l.nome === "CONFERENCE") ev.conferencia = l.valor;
    else if (l.nome === "UID") ev.uid = l.valor;
    else if (l.nome === "STATUS") ev.status = l.valor.toUpperCase();
    else if (l.nome === "DTSTART") ev.inicio = lerData(l.valor, l.params);
    else if (l.nome === "DTEND") ev.fim = lerData(l.valor, l.params);
    else if (l.nome === "DURATION") ev.duracao = lerDuracao(l.valor);
    else if (l.nome === "RRULE") ev.regra = l.valor;
    else if (l.nome === "RECURRENCE-ID") ev.substitui = lerData(l.valor, l.params);
    else if (l.nome === "EXDATE") {
      for (const v of l.valor.split(",")) {
        const d = lerData(v.trim(), l.params);
        if (d) ev.exdatas.push(paraInstante(d));
      }
    }
  }
  return eventos;
}

// ---------- recorrência ----------

const diaDe = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DIA);
const partesDoDia = (dia) => {
  const d = new Date(dia * DIA);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), semana: d.getUTCDay() };
};
const diasNoMes = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function lerRegra(regra) {
  const r = {};
  for (const parte of regra.split(";")) {
    const k = parte.indexOf("=");
    if (k > 0) r[parte.slice(0, k).toUpperCase()] = parte.slice(k + 1);
  }
  return r;
}

// Dias de um mês que batem com BYDAY (ex.: "TU", "2TU", "-1FR").
function diasPorSemanaNoMes(y, m, lista) {
  const total = diasNoMes(y, m);
  const dias = [];
  for (const item of lista) {
    const mm = /^([+-]?\d+)?([A-Z]{2})$/.exec(item.trim().toUpperCase());
    if (!mm) continue;
    const alvo = DIAS_SEMANA.indexOf(mm[2]);
    if (alvo < 0) continue;
    const doMes = [];
    for (let d = 1; d <= total; d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === alvo) doMes.push(d);
    if (!mm[1]) dias.push(...doMes);
    else {
      const n = Number(mm[1]);
      const d = n > 0 ? doMes[n - 1] : doMes[doMes.length + n];
      if (d) dias.push(d);
    }
  }
  return dias;
}

// Gera os dias (em ordem) em que o evento se repete, a partir do primeiro.
function* diasDaRegra(r, inicio, diaJanela, podePular) {
  const freq = (r.FREQ || "").toUpperCase();
  const intervalo = Math.max(1, parseInt(r.INTERVAL, 10) || 1);
  const dia0 = diaDe(inicio.y, inicio.m, inicio.d);
  const porDia = r.BYDAY ? r.BYDAY.split(",").map((x) => x.trim().toUpperCase()) : null;

  if (freq === "DAILY") {
    let k = podePular ? Math.max(0, Math.floor((diaJanela - dia0) / intervalo) - 1) : 0;
    for (let giros = 0; giros < 20000; giros++, k++) {
      const dia = dia0 + k * intervalo;
      if (porDia && !porDia.includes(DIAS_SEMANA[partesDoDia(dia).semana])) continue;
      yield dia;
    }
  } else if (freq === "WEEKLY") {
    const comeco = Math.max(0, DIAS_SEMANA.indexOf((r.WKST || "MO").toUpperCase()));
    const semana0 = dia0 - ((partesDoDia(dia0).semana - comeco + 7) % 7);
    const dias = (porDia || [DIAS_SEMANA[partesDoDia(dia0).semana]])
      .map((c) => DIAS_SEMANA.indexOf(c.replace(/^[+-]?\d+/, "")))
      .filter((n) => n >= 0)
      .map((n) => (n - comeco + 7) % 7)
      .sort((a, b) => a - b);
    if (!dias.length) return;
    let k = podePular ? Math.max(0, Math.floor((diaJanela - semana0) / (7 * intervalo)) - 1) : 0;
    for (let giros = 0; giros < 20000; giros++, k++) {
      for (const desloc of dias) {
        const dia = semana0 + k * 7 * intervalo + desloc;
        if (dia >= dia0) yield dia;
      }
    }
  } else if (freq === "MONTHLY") {
    const porDiaDoMes = r.BYMONTHDAY ? r.BYMONTHDAY.split(",").map((x) => parseInt(x, 10)).filter((n) => n) : null;
    const mes0 = inicio.y * 12 + (inicio.m - 1);
    const janela = partesDoDia(diaJanela);
    let k = podePular ? Math.max(0, Math.floor((janela.y * 12 + janela.m - 1 - mes0) / intervalo) - 1) : 0;
    for (let giros = 0; giros < 20000; giros++, k++) {
      const indice = mes0 + k * intervalo;
      const y = Math.floor(indice / 12);
      const m = (indice % 12) + 1;
      const total = diasNoMes(y, m);
      let dias;
      if (porDiaDoMes) dias = porDiaDoMes.map((n) => (n > 0 ? n : total + 1 + n));
      else if (porDia) dias = diasPorSemanaNoMes(y, m, porDia);
      else dias = [inicio.d];
      dias = [...new Set(dias)].filter((d) => d >= 1 && d <= total).sort((a, b) => a - b);
      for (const d of dias) {
        const dia = diaDe(y, m, d);
        if (dia >= dia0) yield dia;
      }
    }
  } else if (freq === "YEARLY") {
    const janela = partesDoDia(diaJanela);
    let k = podePular ? Math.max(0, Math.floor((janela.y - inicio.y) / intervalo) - 1) : 0;
    for (let giros = 0; giros < 20000; giros++, k++) {
      const y = inicio.y + k * intervalo;
      if (inicio.d <= diasNoMes(y, inicio.m)) yield diaDe(y, inicio.m, inicio.d);
    }
  }
}

function ocorrencias(ev, duracao, de, ate, excluidos) {
  if (!ev.regra) return [paraInstante(ev.inicio)];
  const r = lerRegra(ev.regra);
  const limite = r.UNTIL ? lerData(r.UNTIL.trim(), null) : null;
  const fimRegra = limite ? paraInstante(limite) + (limite.diaInteiro ? DIA - 1 : 0) : Infinity;
  const contagem = parseInt(r.COUNT, 10) || 0;
  const diaJanela = Math.floor((de - duracao) / DIA) - 1;
  const lista = [];
  let n = 0;
  let voltas = 0;
  for (const dia of diasDaRegra(r, ev.inicio, diaJanela, !contagem)) {
    if (++voltas > 20000) break;
    const p = partesDoDia(dia);
    const t = instante(p.y, p.m, p.d, ev.inicio.h, ev.inicio.mi, ev.inicio.s, ev.inicio.zona);
    if (t > fimRegra) break;
    if (contagem && ++n > contagem) break;
    if (t > ate) break;
    if (t + duracao > de && !excluidos.has(t)) lista.push(t);
  }
  return lista;
}

// ---------- API ----------

/** Eventos que ainda não terminaram em `de` e que começam até `ate`, em ordem. */
export function proximosEventos(texto, de, ate) {
  const eventos = lerEventos(texto);
  const substituidos = new Map();
  for (const ev of eventos) {
    if (ev.substitui && ev.uid) {
      if (!substituidos.has(ev.uid)) substituidos.set(ev.uid, new Set());
      substituidos.get(ev.uid).add(paraInstante(ev.substitui));
    }
  }
  const saida = [];
  for (const ev of eventos) {
    const inicio = paraInstante(ev.inicio);
    let duracao = 0;
    if (ev.fim) duracao = Math.max(0, paraInstante(ev.fim) - inicio);
    else if (ev.duracao) duracao = ev.duracao;
    else if (ev.inicio.diaInteiro) duracao = DIA;

    const excluidos = new Set(ev.exdatas);
    if (!ev.substitui && ev.uid && substituidos.has(ev.uid)) for (const t of substituidos.get(ev.uid)) excluidos.add(t);

    const quando = ev.substitui ? [inicio] : ocorrencias(ev, duracao, de, ate, excluidos);
    if (ev.status === "CANCELLED") continue;
    for (const t of quando) {
      if (t + duracao > de && t <= ate) {
        saida.push({
          titulo: ev.titulo || "Compromisso",
          inicio: t,
          fim: t + duracao,
          diaInteiro: ev.inicio.diaInteiro,
          local: ev.local || "",
          link: linkDeReuniao(ev.conferencia, ev.local, ev.descricao),
        });
      }
    }
  }
  return saida.sort((a, b) => a.inicio - b.inicio);
}

/** Mantém a agenda atualizada a partir dos endereços iCal do arquivo de configuração. */
export function criarAgenda({ lerEnderecos, lerDias, registrar }) {
  let eventos = [];
  let configurada = false;
  let erro = "";
  let dias = 14;

  async function atualizar() {
    dias = lerDias();
    const enderecos = lerEnderecos();
    configurada = enderecos.length > 0;
    if (!configurada) {
      eventos = [];
      erro = "";
      return;
    }
    const agora = Date.now();
    const amanha = new Date(agora);
    amanha.setHours(23, 59, 59, 0);
    const ate = amanha.getTime() + (dias - 1) * DIA; // hoje conta como o primeiro dia
    const novos = [];
    let falhas = 0;
    for (const endereco of enderecos) {
      try {
        const controle = new AbortController();
        const tempo = setTimeout(() => controle.abort(), 15000);
        const resposta = await fetch(endereco, { signal: controle.signal, redirect: "follow" });
        clearTimeout(tempo);
        if (!resposta.ok) throw new Error("resposta " + resposta.status);
        novos.push(...proximosEventos(await resposta.text(), agora, ate));
      } catch (e) {
        falhas++;
        registrar("agenda: nao consegui ler um dos enderecos (" + (e && e.message ? e.message : e) + ")");
      }
    }
    // se tudo falhou, mantém o que já tinha
    if (falhas < enderecos.length) {
      eventos = novos.sort((a, b) => a.inicio - b.inicio);
      erro = "";
    } else {
      erro = "sem acesso";
    }
  }

  atualizar();
  setInterval(atualizar, 5 * 60 * 1000).unref();

  return {
    estado() {
      const agora = Date.now();
      return { configurada, erro, dias, proximos: eventos.filter((e) => e.fim > agora).slice(0, 80) };
    },
  };
}
