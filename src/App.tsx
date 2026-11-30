import { useCallback, useEffect, useRef, useState } from "react";
import Face from "./components/Face";
import { Pilha, Ritmo, Tendencia } from "./components/Graficos";
import Volume from "./components/Volume";
import Settings from "./components/Settings";
import PedidoClaude from "./components/PedidoClaude";
import { prepararSom, tocar } from "./som";
import { Day, Focus, Settings as SettingsType, dateKey, defaultSettings, isWorkTime, load, newDay, save } from "./config";
import { bindKeyboard, emit, on } from "./events";
import {
  Mood,
  alertLine,
  calmLine,
  focusDoneLine,
  focusLine,
  greeting,
  satLine,
  sleepLine,
  stoodLine,
  waterLine,
} from "./phrases";
import { useWeather } from "./weather";
import type { Compromisso, SessaoClaudeCode } from "./computador";

const ESTADO_CC: Record<SessaoClaudeCode["estado"], string> = {
  trabalhando: "trabalhando",
  terminou: "terminou",
  esperando: "esperando você",
  "no-computador": "espera no computador",
  pergunta: "pergunta no tablet",
  permissao: "pede permissão no tablet",
};

// Uma fala de uma frase só termina sem ponto, como uma legenda; com mais frases, fica como está.
const fala = (t: string) => (/[.?!]\s/.test(t) ? t : t.replace(/\.$/, ""));
import {
  agruparPorDia,
  ateQuando,
  avisoDeCompromisso,
  ehAteAmanha,
  haQuantoTempo,
  horaDoCompromisso,
  proximoCompromisso,
  quandoCurto,
  quandoRenova,
  reuniaoAgora,
  textoDoCompromisso,
  useComputador,
} from "./computador";

const FOCUS_PRESETS = [15, 25, 45];

// "inicio" é o painel com tudo resumido; as outras são o detalhe de cada bloco.
type Aba = "inicio" | "rotina" | "agenda" | "computador" | "claude" | "atalhos";
const ABAS: { id: Aba; nome: string }[] = [
  { id: "inicio", nome: "Início" },
  { id: "rotina", nome: "Rotina" },
  { id: "agenda", nome: "Agenda" },
  { id: "computador", nome: "Computador" },
  { id: "claude", nome: "Claude" },
  { id: "atalhos", nome: "Atalhos" },
];

// Ícones simples dos atalhos, pelo tipo.
const ICONES: Record<string, string> = {
  reuniao: "M3 7h11.5v10H3zM14.5 10.5L21 7v10l-6.5-3.5",
  passos: "M4 6h11M4 12h11M4 18h7M16 15v6l5-3z",
  bloquear: "M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13zM12 14.5v2.5",
  recorte: "M6 3v4M3 6h4M18 21v-4M21 18h-4M10 6h8v8M6 10v8h8",
  site: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3.5 12h17M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18",
  pasta: "M3 6.5h6l2 2h10v10.5H3z",
  fluxo: "M13 3L5 13.5h6L10 21l8-10.5h-6z",
};

function MicIcone({ mudo }: { mudo: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
      {mudo && <path d="M4 3l16 18" />}
    </svg>
  );
}
const MIN = 60 * 1000;

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

// Mantém a tela ligada quando o navegador permite (o modo quiosque também resolve).
function useWakeLock() {
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<unknown> } };
    const request = () => {
      if (document.visibilityState === "visible" && nav.wakeLock) nav.wakeLock.request("screen").catch(() => {});
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => document.removeEventListener("visibilitychange", request);
  }, []);
}

// Tela cheia: esconde a barra do navegador. O navegador só permite entrar depois de um toque,
// então a escolha fica salva e o app volta à tela cheia no primeiro toque depois de recarregar.
type Tela = HTMLElement & { webkitRequestFullscreen?: () => void; mozRequestFullScreen?: () => void };
type Doc = Document & {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
  mozCancelFullScreen?: () => void;
};

const emTelaCheia = () => {
  const d = document as Doc;
  return Boolean(d.fullscreenElement || d.webkitFullscreenElement || d.mozFullScreenElement);
};

function entrarEmTelaCheia() {
  const el = document.documentElement as Tela;
  try {
    const pedido = el.requestFullscreen
      ? el.requestFullscreen()
      : el.webkitRequestFullscreen
      ? el.webkitRequestFullscreen()
      : el.mozRequestFullScreen
      ? el.mozRequestFullScreen()
      : undefined;
    if (pedido && typeof (pedido as Promise<void>).catch === "function") (pedido as Promise<void>).catch(() => {});
  } catch {
    // navegador sem suporte: fica como está
  }
}

function sairDaTelaCheia() {
  const d = document as Doc;
  try {
    if (d.exitFullscreen) d.exitFullscreen().catch(() => {});
    else if (d.webkitExitFullscreen) d.webkitExitFullscreen();
    else if (d.mozCancelFullScreen) d.mozCancelFullScreen();
  } catch {
    // idem
  }
}

function useTelaCheia() {
  const [ativa, setAtiva] = useState(emTelaCheia);
  const preferida = useRef(load<boolean>("telaCheia", false));

  useEffect(() => {
    const aoMudar = () => setAtiva(emTelaCheia());
    const eventos = ["fullscreenchange", "webkitfullscreenchange", "mozfullscreenchange"];
    eventos.forEach((e) => document.addEventListener(e, aoMudar));
    // depois de recarregar, o primeiro toque devolve a tela cheia
    const aoTocar = () => {
      if (preferida.current && !emTelaCheia()) entrarEmTelaCheia();
    };
    document.addEventListener("click", aoTocar, true);
    return () => {
      eventos.forEach((e) => document.removeEventListener(e, aoMudar));
      document.removeEventListener("click", aoTocar, true);
    };
  }, []);

  const alternar = useCallback(() => {
    const entrar = !emTelaCheia();
    preferida.current = entrar;
    save("telaCheia", entrar);
    if (entrar) entrarEmTelaCheia();
    else sairDaTelaCheia();
  }, []);

  return { ativa, alternar };
}

const two = (n: number) => String(n).padStart(2, "0");

function Digits({ text }: { text: string }) {
  return (
    <span className="digits">
      {text.split("").map((c, i) => (
        <span key={i} className={c === ":" ? "digits__sep" : "digits__n"}>
          {c}
        </span>
      ))}
    </span>
  );
}

export default function App() {
  const now = useNow();
  const date = new Date(now);
  useWakeLock();

  const [settings, setSettings] = useState<SettingsType>(() => load("settings", defaultSettings));
  const [day, setDay] = useState<Day>(() => {
    const stored = load<Day>("day", newDay(new Date()));
    // ao abrir o app não dá para saber há quanto tempo você está sentado: recomeça a contagem
    return stored.date === dateKey(new Date()) ? { ...stored, sitSince: null, away: false } : newDay(new Date());
  });
  const [focus, setFocus] = useState<Focus>(() => load<Focus>("focus", null));
  const [said, setSaid] = useState<{ text: string; until: number; cheer: boolean } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [aba, setAba] = useState<Aba>("inicio");
  // O detalhe de um bloco volta sozinho para o painel depois de um minuto sem toque.
  const ultimoToque = useRef(Date.now());
  const openedAt = useRef(Date.now());
  const weather = useWeather(settings.lat, settings.lon);
  const {
    dados: computador,
    comandar,
    ajustarSom,
    definirVolume,
    alternarMicrofone,
    entrarReuniao,
    executarAtalho,
    responderClaude,
  } = useComputador();
  // resposta rápida dos botões que mandam algo para o computador ("Abrindo", "Feito", "Não deu")
  const [retorno, setRetorno] = useState<{ chave: string; texto: string } | null>(null);
  const avisar = (chave: string, promessa: Promise<boolean>, ok: string, enquanto = "Enviando") => {
    setRetorno({ chave, texto: enquanto });
    promessa.then((deu) => {
      setRetorno({ chave, texto: deu ? ok : "Não deu" });
      window.setTimeout(() => setRetorno((r) => (r && r.chave === chave ? null : r)), 2500);
    });
  };
  const textoDe = (chave: string, padrao: string) => (retorno && retorno.chave === chave ? retorno.texto : padrao);
  // Atalho tocado no painel ou na grade: a nova reunião avisa o link copiado
  const tocarAtalho = (i: number, tipo: string) => {
    const reuniao = tipo === "reuniao";
    avisar(
      "at" + i,
      executarAtalho(i).then((r) => {
        if (r.ok && r.link) say(`Link copiado: ${r.link.replace("https://", "")}. É só colar no WhatsApp.`);
        return r.ok;
      }),
      reuniao ? "Link copiado" : "Feito",
      reuniao ? "Criando sala" : tipo === "passos" ? "Rodando" : "Enviando"
    );
  };
  const telaCheia = useTelaCheia();

  useEffect(() => save("settings", settings), [settings]);
  useEffect(() => save("day", day), [day]);
  useEffect(() => save("focus", focus), [focus]);

  const say = useCallback((text: string, cheer = true) => {
    setSaid({ text, until: Date.now() + 6000, cheer });
  }, []);

  const working = isWorkTime(date, settings) || now < day.overtimeUntil;

  // Virada do dia e controle de "sentado" conforme o expediente.
  useEffect(() => {
    if (day.date !== dateKey(date)) {
      setDay(newDay(date));
    } else if (working && !day.away && day.sitSince === null) {
      setDay((d) => ({ ...d, sitSince: Date.now() }));
    } else if (!working && (day.sitSince !== null || day.away)) {
      setDay((d) => ({ ...d, sitSince: null, away: false }));
    }
  }, [now, working, day.date, day.away, day.sitSince]); // eslint-disable-line

  // Eventos vindos do toque, do teclado e (na fase 2) do ESP32.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const dayRef = useRef(day);
  dayRef.current = day;
  useEffect(() => {
    const offBus = on((event) => {
      if (event === "agua") {
        say(waterLine(dayRef.current.water + 1, settingsRef.current.waterGoal));
        setDay((d) => ({ ...d, water: d.water + 1 }));
      }
      if (event === "levantou") {
        setDay((d) => (d.away ? d : { ...d, away: true, awaySince: Date.now(), sitSince: null, standUps: d.standUps + 1 }));
        say(stoodLine);
      }
      if (event === "sentou") {
        setDay((d) => ({ ...d, away: false, awaySince: null, sitSince: Date.now() }));
        say(satLine, false);
      }
    });
    const offKeys = bindKeyboard();
    return () => {
      offBus();
      offKeys();
    };
  }, [say]);

  // Fim do foco.
  useEffect(() => {
    if (focus && now >= focus.endsAt) {
      setFocus(null);
      setDay((d) => ({ ...d, focusDone: d.focusDone + 1 }));
      say(focusDoneLine);
    }
  }, [now, focus, say]);

  // Presença vinda do computador: em reunião ou assistindo, ficar parado não é ter saído.
  const pres = computador && computador.presenca ? computador.presenca : null;
  const emReuniao = Boolean(pres && pres.estado === "reuniao");
  const assistindo = Boolean(pres && pres.estado === "assistindo");
  const emReuniaoRef = useRef(false);
  emReuniaoRef.current = emReuniao;
  useEffect(() => {
    if (!pres || !working) return;
    // saiu: minutos sem mouse, sem chamada e sem vídeo (e isso começou depois que você sentou)
    if (pres.estado === "ausente" && !day.away && pres.desde > (day.sitSince || 0)) {
      const saiuEm = pres.ultimoToque || Date.now();
      setDay((d) => (d.away ? d : { ...d, away: true, awaySince: saiuEm, sitSince: null, standUps: d.standUps + 1 }));
      return;
    }
    // voltou: mexeu no computador depois de sair (pelo botão ou sozinho)
    if (day.away && pres.estado !== "ausente" && pres.ultimoToque && pres.ultimoToque > (day.awaySince || 0) + 5000) {
      setDay((d) => ({ ...d, away: false, awaySince: null, sitSince: Date.now() }));
      say(satLine, false);
      return;
    }
    // saiu e voltou antes de virar "ausente": conta como pausa e zera o tempo sentado
    const p = pres.pausa;
    if (p && !day.away && day.sitSince !== null && p.fim > day.pausaVista && p.fim > day.sitSince) {
      setDay((d) => ({ ...d, pausaVista: p.fim, sitSince: p.fim, standUps: d.standUps + 1 }));
      say(`Vi que você saiu da mesa por ${Math.max(1, Math.round((p.fim - p.inicio) / MIN))} min. Contagem zerada.`, false);
    }
  }, [pres && pres.estado, pres && pres.ultimoToque, pres && pres.pausa && pres.pausa.fim, day.away, working]); // eslint-disable-line

  const sitMin = day.sitSince ? Math.floor((now - day.sitSince) / MIN) : 0;
  const overLimit = day.sitSince !== null && sitMin >= settings.sitLimitMin;
  // em reunião o aviso de levantar espera a chamada acabar
  const horaDeLevantar = overLimit && !emReuniao;
  const talking = said && now < said.until ? said : null;

  let mood: Mood = "calm";
  if (!working) mood = "sleep";
  else if (focus || emReuniao) mood = "focus";
  else if (horaDeLevantar) mood = "alert";
  if (talking && talking.cheer && mood !== "sleep") mood = "cheer";

  const midia = computador ? computador.midia : null;
  const compromisso = computador ? proximoCompromisso(computador.agenda.proximos, now) : null;
  const aviso = avisoDeCompromisso(compromisso, now);

  // A fala é o único canal de informação da tela inicial: uma frase por vez, em rodízio.
  const ambiente = [calmLine(now), `${day.water} de ${settings.waterGoal} copos de água hoje.`];
  if (day.sitSince !== null && sitMin >= 10) ambiente.push(`Sentado há ${sitMin} minutos.`);
  if (compromisso && ehAteAmanha(compromisso, now)) ambiente.push(textoDoCompromisso(compromisso, now) + ".");
  if (midia && midia.tocando && midia.titulo) ambiente.push(`Tocando: ${midia.titulo}.`);
  const sala = computador && computador.ultimaReuniao;
  if (sala && now - sala.em < 10 * MIN) ambiente.push(`Sala criada: ${sala.link.replace("https://", "")}.`);
  const dispositivos = computador && computador.dispositivos ? computador.dispositivos : [];
  const somPc = computador && computador.som ? computador.som : null;
  for (const d of dispositivos) {
    if (d.bateria <= 20) ambiente.push(`${d.nome} com ${d.bateria}% de bateria.`);
  }
  const claude = computador && computador.claude ? computador.claude : null;
  if (claude && claude.sessao) {
    ambiente.push(
      claude.sessao.uso >= 85
        ? `Limite do Claude em ${claude.sessao.uso}% nesta sessão, renova ${quandoRenova(claude.sessao.renovaEm, now)}.`
        : `Claude: ${claude.sessao.uso}% da sessão${claude.semana ? ` e ${claude.semana.uso}% da semana` : ""}.`
    );
  }

  // Claude Code: conversas recentes e pedidos que esperam no tablet
  const cc = computador && computador.claudeCode ? computador.claudeCode : null;
  const pedidosCc = cc ? cc.pedidos : [];
  const sessoesCc = cc ? cc.sessoes.filter((x) => x.estado !== "terminou" || now - x.desde < 3 * 3600000) : [];
  for (const x of sessoesCc) {
    if (x.estado === "terminou" && now - x.desde < 10 * MIN) ambiente.push(`Claude terminou em ${x.projeto}${x.resumo ? ": " + x.resumo : "."}`);
    if (x.estado === "esperando" || x.estado === "no-computador") ambiente.push(`Claude espera você em ${x.projeto}.`);
  }

  let line = ambiente[Math.floor(now / 12000) % ambiente.length];
  if (now - openedAt.current < 2 * MIN) line = greeting(date, settings.userName);
  if (horaDeLevantar) line = alertLine(sitMin);
  if (emReuniao) line = overLimit ? "Em reunião. Quando acabar, levante um pouco." : "Em reunião. Fico quieto até acabar.";
  if (focus) line = focusLine;
  if (aviso) line = aviso;
  if (pedidosCc.length) line = `Claude precisa de você em ${pedidosCc[0].projeto}.`;
  if (!working) line = sleepLine;
  if (talking) line = talking.text;

  // Hora de levantar ou compromisso chegando: volta para a tela inicial, onde a fala aparece.
  const alerta = horaDeLevantar || Boolean(aviso);
  useEffect(() => {
    if (alerta) setAba("inicio");
  }, [alerta]);
  useEffect(() => {
    if (aba !== "inicio" && !showSettings && now - ultimoToque.current > MIN) setAba("inicio");
  }, [now, aba, showSettings]);

  // Avisos do Claude Code: um toque quando chega um pedido e quando uma resposta fica pronta.
  const avisados = useRef<Record<string, number>>({});
  const primeiroPedido = pedidosCc.length ? pedidosCc[0].id : "";
  useEffect(() => {
    if (primeiroPedido && !emReuniaoRef.current) tocar("pedido");
  }, [primeiroPedido]);
  const prontas = sessoesCc
    .filter((x) => x.estado === "terminou" && x.desde > openedAt.current)
    .map((x) => x.id + ":" + x.desde)
    .join(",");
  useEffect(() => {
    for (const x of sessoesCc) {
      if (x.estado !== "terminou" || x.desde <= openedAt.current || avisados.current[x.id] === x.desde) continue;
      avisados.current[x.id] = x.desde;
      if (!emReuniaoRef.current) tocar("pronto");
      say(`Claude terminou em ${x.projeto}.`);
    }
  }, [prontas]); // eslint-disable-line

  const clock = `${two(date.getHours())}:${two(date.getMinutes())}`;
  const dateText = date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  const settingsButton = (
    <button className="gear" onClick={() => setShowSettings(true)} aria-label="Abrir ajustes">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2.4" />
        <circle cx="8" cy="17" r="2.4" />
      </svg>
    </button>
  );

  const pedidoNaTela = pedidosCc.length ? (
    <PedidoClaude key={pedidosCc[0].id} pedido={pedidosCc[0]} total={pedidosCc.length} responder={responderClaude} />
  ) : null;

  const sheet = showSettings && (
    <Settings
      value={settings}
      onClose={() => setShowSettings(false)}
      onSave={(s) => {
        setSettings(s);
        setShowSettings(false);
      }}
    />
  );

  // Fim de expediente: só rosto, relógio e o resumo do dia.
  if (mood === "sleep") {
    return (
      <main className="app app--solo" data-mood="sleep">
        <Face mood="sleep" />
        <div className="solo__clock">{clock}</div>
        <p className="solo__line">{fala(line)}</p>
        <p className="solo__summary">
          Hoje: {day.water} de {settings.waterGoal} copos de água, {day.standUps}{" "}
          {day.standUps === 1 ? "pausa" : "pausas"} para levantar e {day.focusDone}{" "}
          {day.focusDone === 1 ? "bloco" : "blocos"} de foco.
        </p>
        <button
          className="btn btn--quiet"
          onClick={() => setDay((d) => ({ ...d, overtimeUntil: Date.now() + 60 * MIN }))}
        >
          Ainda estou trabalhando
        </button>
        {settingsButton}
        {sheet}
        {pedidoNaTela}
      </main>
    );
  }

  // Foco: a tela vira só a contagem.
  if (focus) {
    const left = Math.max(0, focus.endsAt - now);
    const total = focus.minutes * MIN;
    const text = `${two(Math.floor(left / MIN))}:${two(Math.floor((left % MIN) / 1000))}`;
    return (
      <main className="app app--solo" data-mood={mood}>
        <Face mood={mood} />
        <div className="solo__clock">
          <Digits text={text} />
        </div>
        <div className="bar" aria-hidden="true">
          <div className="bar__fill" style={{ transform: `scaleX(${1 - left / total})` }} />
        </div>
        <p className="solo__line">{fala(line)}</p>
        <button className="btn btn--quiet" onClick={() => setFocus(null)}>
          Encerrar foco
        </button>
        {sheet}
        {pedidoNaTela}
      </main>
    );
  }

  const pc = computador ? computador.pc : null;
  const hist = pc && pc.historico ? pc.historico : { cpu: [], memoria: [], gpu: [] };
  const medidores: { nome: string; valor: number | null; detalhe: string; serie: number[] }[] = pc
    ? [
        { nome: "Processador", valor: pc.cpu, detalhe: "", serie: hist.cpu },
        {
          nome: "Memória",
          valor: pc.memoria,
          serie: hist.memoria,
          detalhe:
            pc.memoriaUsadaGb !== null && pc.memoriaTotalGb !== null
              ? `${String(pc.memoriaUsadaGb).replace(".", ",")} de ${String(pc.memoriaTotalGb).replace(".", ",")} GB`
              : "",
        },
        { nome: "Placa de vídeo", valor: pc.gpu, detalhe: pc.gpuTemp !== null ? `${pc.gpuTemp}°` : "", serie: hist.gpu },
      ].filter((m) => m.valor !== null)
    : [];

  const segmentos = [];
  for (let i = 0; i < Math.max(settings.waterGoal, day.water); i++) {
    segmentos.push(<i key={i} className={i < day.water ? "seg seg--full" : "seg"} />);
  }

  // Reunião começando ou em andamento: o "Entrar" da Agenda vira o botão principal.
  const reuniao = computador ? reuniaoAgora(computador.agenda.proximos, now) : null;
  const microfone = computador && computador.microfone ? computador.microfone : null;
  const listaAtalhos = computador && computador.atalhos ? computador.atalhos : [];

  const abrir = (destino: Aba) => {
    ultimoToque.current = Date.now();
    setAba(destino);
  };
  // Botões dentro de um bloco fazem a sua ação sem abrir o detalhe do bloco.
  const so = (fazer: () => void) => (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    fazer();
  };
  const seta = (
    <svg className="blk__chev" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
  const cabecalho = (destino: Aba, nome: string) => (
    <button className="blk__head" onClick={so(() => abrir(destino))} aria-label={`Abrir ${nome}`}>
      <h2>{nome}</h2>
      {seta}
    </button>
  );
  const proximos = computador ? computador.agenda.proximos.filter((c) => !c.diaInteiro && c.fim > now).slice(0, 2) : [];
  const baixas = dispositivos.filter((d) => d.bateria <= 20);

  const semComputador = <p className="empty">Sem conexão com o computador</p>;

  // Onde entra a risca de "agora" na agenda: antes do primeiro compromisso de hoje que ainda não começou.
  const hoje = new Date(now).setHours(0, 0, 0, 0);
  const marcaDeAgora = (g: { dia: number; itens: Compromisso[] }) =>
    g.dia !== hoje ? -1 : (i => (i < 0 ? g.itens.length : i))(g.itens.findIndex((c) => !c.diaInteiro && c.inicio > now));
  const hora = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  return (
    <main
      className="app"
      data-mood={mood}
      onPointerDown={() => {
        ultimoToque.current = Date.now();
        prepararSom();
      }}
    >
      <section className="stage">
        <div className="stage__tools">
          <button
            className="gear"
            onClick={(e) => {
              e.stopPropagation();
              telaCheia.alternar();
            }}
            aria-label={telaCheia.ativa ? "Sair da tela cheia" : "Entrar em tela cheia"}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {telaCheia.ativa ? (
                <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
              ) : (
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              )}
            </svg>
          </button>
          {settingsButton}
        </div>
        <Face mood={mood} />
        <p className="stage__line" aria-live="polite">
          {fala(line)}
        </p>
        <p className="stage__name">{settings.butlerName}</p>
        {(microfone || somPc) && (
          <div className="controls">
        {microfone && (
          <button
            className={microfone.mudo ? "mic mic--off" : reuniao || emReuniao ? "mic mic--live" : "mic"}
            onClick={alternarMicrofone}
            aria-pressed={microfone.mudo}
            aria-label={microfone.mudo ? "Microfone mudo. Toque para ligar" : "Microfone ligado. Toque para silenciar"}
          >
            <MicIcone mudo={microfone.mudo} />
            <span className="mic__longo">{microfone.mudo ? "Microfone mudo" : "Microfone ligado"}</span>
            <span className="mic__curto">{microfone.mudo ? "Mudo" : "Ligado"}</span>
          </button>
        )}
        {somPc && <Volume som={somPc} aoMudar={definirVolume} aoSilenciar={() => ajustarSom("mudo")} />}
          </div>
        )}
      </section>

      <div className="side">
      {aba === "inicio" && (
        <section className="painel" aria-label="Painel">
          <div className="blk blk--clock">
            <div className="home__clock">{clock}</div>
            <p className="home__date">{dateText}</p>
            {weather && (
              <p className="home__weather">
                {weather.temp}° em {settings.city}, {weather.label.toLowerCase()}
                {weather.rain >= 40 ? `, ${weather.rain}% de chance de chuva` : ""}
              </p>
            )}
          </div>

          <div className="blk blk--card" onClick={() => abrir("agenda")}>
            {cabecalho("agenda", "Agenda")}
            {!computador ? (
              <p className="blk__quiet">Sem conexão com o computador</p>
            ) : !computador.agenda.configurada ? (
              <p className="blk__quiet">Agenda não conectada</p>
            ) : proximos.length === 0 ? (
              <p className="blk__quiet">Nada marcado nos próximos dias</p>
            ) : (
              <>
                <div className="next">
                  <div className="next__text">
                    <p className={proximos[0].inicio <= now ? "next__when next__when--now" : "next__when"}>
                      {quandoCurto(proximos[0], now)}
                    </p>
                    <p className="next__title">{proximos[0].titulo}</p>
                    <p className="blk__meta">{[ateQuando(proximos[0]), proximos[0].local].filter(Boolean).join(", ")}</p>
                  </div>
                  {proximos[0].link && (
                    <button
                      className={reuniao && reuniao.inicio === proximos[0].inicio ? "btn btn--small" : "btn btn--quiet btn--small"}
                      onClick={so(() => avisar("ev" + proximos[0].inicio, entrarReuniao(proximos[0].inicio), "Abrindo"))}
                    >
                      {textoDe("ev" + proximos[0].inicio, "Entrar")}
                    </button>
                  )}
                </div>
                {proximos[1] && (
                  <p className="next__after">
                    <span>{quandoCurto(proximos[1], now)}</span>
                    {proximos[1].titulo}
                  </p>
                )}
              </>
            )}
          </div>

          <div className={overLimit ? "blk blk--card blk--alert" : "blk blk--card"} onClick={() => abrir("rotina")}>
            {cabecalho("rotina", "Rotina")}
            <div className="row">
              <div className="row__text">
                <p className="row__fig">
                  {day.water}
                  <small>de {settings.waterGoal} copos</small>
                </p>
                <div className="segs">{segmentos}</div>
              </div>
              <button className="btn btn--quiet btn--small" onClick={so(() => emit("agua"))}>
                Bebi um copo
              </button>
            </div>
            <div className="row">
              <div className="row__text">
                <p className="row__fig">
                  {day.away ? "Em pausa" : sitMin}
                  {!day.away && (
                    <small>
                      {sitMin === 1 ? "minuto sentado" : "min sentado"}
                      {emReuniao ? " · em reunião" : assistindo ? " · assistindo" : ""}
                    </small>
                  )}
                </p>
                <div className="bar" aria-hidden="true">
                  <div
                    className="bar__fill"
                    style={{ transform: `scaleX(${day.away ? 0 : Math.min(1, sitMin / settings.sitLimitMin)})` }}
                  />
                </div>
              </div>
              {day.away ? (
                <button className="btn btn--small" onClick={so(() => emit("sentou"))}>
                  Voltei
                </button>
              ) : (
                <button className={overLimit ? "btn btn--small" : "btn btn--quiet btn--small"} onClick={so(() => emit("levantou"))}>
                  Levantei
                </button>
              )}
            </div>
          </div>

          <div className="blk blk--card" onClick={() => abrir("computador")}>
            {cabecalho("computador", "Música")}
            {!computador ? (
              <p className="blk__quiet">Sem conexão com o computador</p>
            ) : (
              <>
                <p className="next__title next__title--one">{midia ? midia.titulo || "Reprodução em andamento" : "Nada tocando"}</p>
                <p className="blk__meta">
                  {midia ? [midia.artista, midia.app].filter(Boolean).join(", ") : "No computador"}
                </p>
                <div className="music__btns music__btns--small">
                  <button onClick={so(() => comandar("anterior"))} aria-label="Faixa anterior">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M7 6v12M19 6.5v11L10 12z" />
                    </svg>
                  </button>
                  <button
                    className="music__main"
                    onClick={so(() => comandar("alternar"))}
                    aria-label={midia && midia.tocando ? "Pausar" : "Tocar"}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      {midia && midia.tocando ? <path d="M8 5.5v13M16 5.5v13" /> : <path d="M8 5.5v13l11-6.5z" />}
                    </svg>
                  </button>
                  <button onClick={so(() => comandar("proxima"))} aria-label="Próxima faixa">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M17 6v12M5 6.5v11L14 12z" />
                    </svg>
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="blk blk--card" onClick={() => abrir("computador")}>
            {cabecalho("computador", "Computador")}
            {!pc ? (
              <p className="blk__quiet">Sem conexão com o computador</p>
            ) : (
              <>
                <div className="stats">
                  {medidores.map((m) => (
                    <p key={m.nome} className={(m.valor || 0) >= 90 ? "stat stat--hot" : "stat"}>
                      <strong>{m.valor}%</strong>
                      <span>{m.nome === "Placa de vídeo" ? "Vídeo" : m.nome}</span>
                    </p>
                  ))}
                </div>
                <p className={baixas.length ? "blk__meta blk__meta--warn" : "blk__meta"}>
                  {baixas.length
                    ? baixas.map((d) => `${d.nome} com ${d.bateria}%`).join(", ")
                    : dispositivos.length
                    ? `Baterias ok, a menor com ${Math.min(...dispositivos.map((d) => d.bateria))}%`
                    : "Sem aparelhos Bluetooth com bateria"}
                </p>
              </>
            )}
          </div>

          <div className="blk blk--card" onClick={() => abrir("claude")}>
            {cabecalho("claude", "Claude")}
            {sessoesCc.length > 0 && (
              <ul className="cc">
                {sessoesCc.slice(0, 2).map((x) => (
                  <li key={x.id} className={"cc__row cc__row--" + x.estado}>
                    <i aria-hidden="true" />
                    <strong>{x.projeto}</strong>
                    <span>
                      {ESTADO_CC[x.estado]}
                      {x.estado === "terminou" ? " " + haQuantoTempo(x.desde, now).replace("agora há pouco", "agora") : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {sessoesCc.length > 0 ? (
              claude && (
                <p className="blk__meta">
                  Limites: sessão {claude.sessao ? claude.sessao.uso : 0}%, semana {claude.semana ? claude.semana.uso : 0}%
                </p>
              )
            ) : !claude ? (
              <p className="blk__quiet">
                {computador && computador.pareado === false ? "Digite o código do tablet nos ajustes" : "Sem dados do Claude ainda"}
              </p>
            ) : (
              [
                { nome: "Sessão", j: claude.sessao, duracao: 5 * 3600000 },
                { nome: "Semana", j: claude.semana, duracao: 7 * 86400000 },
              ].map((l) => {
                const tempo = l.j ? Math.round((100 * (now - (l.j.renovaEm - l.duracao))) / l.duracao) : 0;
                const acima = l.j ? l.j.uso > tempo + 5 : false;
                return (
                  <div className="limit" key={l.nome}>
                    <p className="limit__fig">
                      <span>{l.nome}</span>
                      <strong className={acima ? "limit__hot" : undefined}>{l.j ? `${l.j.uso}%` : "0%"}</strong>
                    </p>
                    <Ritmo uso={l.j ? l.j.uso : 0} tempo={tempo} quente={l.j ? l.j.uso >= 85 || acima : false} />
                  </div>
                );
              })
            )}
          </div>

          {computador && (
            <div className="blk blk--strip">
              {listaAtalhos.slice(0, 4).map((a, i) => (
                <button key={a.nome + i} className="chip" onClick={() => tocarAtalho(i, a.tipo)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={ICONES[a.tipo] || ICONES.site} />
                  </svg>
                  <span>{textoDe("at" + i, a.nome)}</span>
                </button>
              ))}
              <button className="chip chip--more" onClick={() => abrir("atalhos")} aria-label="Todos os atalhos">
                <span>{listaAtalhos.length > 4 ? `Mais ${listaAtalhos.length - 4}` : "Atalhos"}</span>
                {seta}
              </button>
            </div>
          )}
        </section>
      )}

      {aba !== "inicio" && (
        <header className="detail">
          <button className="detail__back" onClick={() => abrir("inicio")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 6l-6 6 6 6" />
            </svg>
            Painel
          </button>
          <h1>{(ABAS.filter((a) => a.id === aba)[0] || ABAS[0]).nome}</h1>
        </header>
      )}

      {aba === "rotina" && (
        <section className="view cols">
          <div className="col">
            <h2>Água</h2>
            <p className="big">
              {day.water}
              <small>de {settings.waterGoal} copos</small>
            </p>
            <div className="segs">{segmentos}</div>
            <div className="col__actions">
              <button className="btn" onClick={() => emit("agua")}>
                Bebi um copo
              </button>
              {day.water > 0 && (
                <button
                  className="btn btn--quiet"
                  onClick={() => setDay((d) => ({ ...d, water: Math.max(0, d.water - 1) }))}
                  aria-label="Desfazer um copo"
                >
                  −1
                </button>
              )}
            </div>
          </div>

          <div className={overLimit ? "col col--alert" : "col"}>
            <h2>Sentado</h2>
            <p className="big">
              {day.away ? "0" : sitMin}
              <small>{day.away ? "em pausa" : sitMin === 1 ? "minuto" : "minutos"}</small>
            </p>
            <div className="bar" aria-hidden="true">
              <div
                className="bar__fill"
                style={{ transform: `scaleX(${day.away ? 0 : Math.min(1, sitMin / settings.sitLimitMin)})` }}
              />
            </div>
            {/* o que o mordomo está entendendo agora, para conferir quando algo parecer errado */}
            <p className="col__note">
              {!computador
                ? "Sem conexão com o computador"
                : !pres
                ? "O computador ainda não informa a presença. Reinicie o servidor do mordomo"
                : `Agora: ${({ ativo: "na mesa", reuniao: "em reunião", assistindo: "assistindo", ausente: "fora da mesa" } as Record<string, string>)[pres.estado]}${
                    pres.motivo ? ", " + pres.motivo : ""
                  }`}
            </p>
            <div className="col__actions">
              {day.away ? (
                <button className="btn" onClick={() => emit("sentou")}>
                  Voltei
                </button>
              ) : (
                <button className="btn" onClick={() => emit("levantou")}>
                  Levantei
                </button>
              )}
            </div>
          </div>

          <div className="col">
            <h2>Foco</h2>
            <p className="big">
              {day.focusDone}
              <small>{day.focusDone === 1 ? "bloco hoje" : "blocos hoje"}</small>
            </p>
            <div className="bar bar--none" aria-hidden="true" />
            <div className="col__actions">
              {FOCUS_PRESETS.map((m) => (
                <button
                  key={m}
                  className="btn btn--quiet btn--chip"
                  onClick={() => setFocus({ endsAt: Date.now() + m * MIN, minutes: m })}
                  aria-label={`Começar foco de ${m} minutos`}
                >
                  {m}
                  <small>min</small>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {aba === "agenda" && (
        <section className="view agenda">
          {!computador ? (
            semComputador
          ) : !computador.agenda.configurada ? (
            <p className="empty">
              Agenda não conectada. Cole o endereço iCal da sua agenda no arquivo mordomo.config.json, na pasta do
              projeto.
            </p>
          ) : computador.agenda.proximos.length === 0 ? (
            <p className="empty">Sem compromissos nos próximos {computador.agenda.dias || 14} dias.</p>
          ) : (
            <div className="days">
              {agruparPorDia(computador.agenda.proximos, now).map((g) => (
                <div className="day" key={g.dia}>
                  <h2>{g.rotulo}</h2>
                  <ul className="events">
                    {g.itens.map((c, i) => [
                      i === marcaDeAgora(g) && (
                        <li className="event event--mark" key="agora" aria-label={"Agora, " + hora(now)}>
                          <span>{hora(now)}</span>
                          <i />
                        </li>
                      ),
                      <li
                        key={c.inicio + c.titulo + i}
                        className={c.inicio <= now && !c.diaInteiro ? "event event--now" : "event"}
                      >
                        <span className="event__when">{horaDoCompromisso(c, now)}</span>
                        <span className="event__what">
                          <strong>{c.titulo}</strong>
                          <small>{[ateQuando(c), c.local].filter(Boolean).join(", ")}</small>
                        </span>
                        {c.link && (
                          <button
                            className="btn btn--quiet btn--small"
                            onClick={() => avisar("ev" + c.inicio, entrarReuniao(c.inicio), "Abrindo")}
                          >
                            {textoDe("ev" + c.inicio, "Entrar")}
                          </button>
                        )}
                      </li>,
                    ])}
                    {marcaDeAgora(g) === g.itens.length && (
                      <li className="event event--mark" key="agora" aria-label={"Agora, " + hora(now)}>
                        <span>{hora(now)}</span>
                        <i />
                      </li>
                    )}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {aba === "computador" && (
        <section className="view pc">
          {!computador ? (
            semComputador
          ) : (
            <>
              <div className="pc__top">
              <div className="music">
                <h2>{midia ? (midia.tocando ? "Tocando agora" : "Em pausa") : "Música"}</h2>
                {midia ? (
                  <>
                    <p className="music__title">{midia.titulo || "Reprodução em andamento"}</p>
                    <p className="music__artist">{[midia.artista, midia.app].filter(Boolean).join(", ")}</p>
                    <div className="music__btns">
                      <button onClick={() => comandar("anterior")} aria-label="Faixa anterior">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M7 6v12M19 6.5v11L10 12z" />
                        </svg>
                      </button>
                      <button className="music__main" onClick={() => comandar("alternar")} aria-label={midia.tocando ? "Pausar" : "Tocar"}>
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          {midia.tocando ? <path d="M8 5.5v13M16 5.5v13" /> : <path d="M8 5.5v13l11-6.5z" />}
                        </svg>
                      </button>
                      <button onClick={() => comandar("proxima")} aria-label="Próxima faixa">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M17 6v12M5 6.5v11L14 12z" />
                        </svg>
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="music__artist">Nada tocando no computador</p>
                )}
              </div>
              </div>
              <div className="meters">
                {medidores.map((m) => (
                  <div className="meter" key={m.nome}>
                    <h2>{m.nome}</h2>
                    <p className="big big--small">{m.valor}%</p>
                    <Tendencia valores={m.serie.length ? m.serie : [m.valor || 0]} quente={(m.valor || 0) >= 90} />
                    <p className="meter__peak">
                      {m.serie.length < 2
                        ? m.detalhe || "Medindo"
                        : m.detalhe
                        ? `${m.detalhe}, pico ${Math.max(...m.serie)}%`
                        : `Pico de ${Math.max(...m.serie)}% em 2 min`}
                    </p>
                  </div>
                ))}
              </div>
              {dispositivos.length > 0 && (
                <div className="devices">
                  <h2>Bateria</h2>
                  <ul>
                    {dispositivos.map((d) => (
                      <li key={d.nome} className={d.bateria <= 20 ? "device device--low" : "device"}>
                        <Pilha nivel={d.bateria} baixa={d.bateria <= 20} />
                        <span className="device__text">
                          <strong>
                            {d.bateria}%{d.bateria <= 20 ? <em>baixa</em> : null}
                          </strong>
                          <span>{d.nome}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {aba === "claude" && (
        <section className="view claude">
          {sessoesCc.length > 0 && (
            <ul className="ccs">
              {sessoesCc.map((x) => (
                <li key={x.id} className={"cc__row cc__row--" + x.estado}>
                  <i aria-hidden="true" />
                  <span className="ccs__text">
                    <strong>
                      {x.projeto}
                      <em>
                        {ESTADO_CC[x.estado]}, {haQuantoTempo(x.desde, now)}
                      </em>
                    </strong>
                    {x.resumo && <small>{x.resumo}</small>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!computador ? (
            semComputador
          ) : !claude ? (
            <p className="empty">
              Sem dados do Claude ainda. Configure a linha de status do Claude Code (o passo a passo está no README) e
              use o Claude Code neste computador.
            </p>
          ) : (
            <>
              <div className="rows">
                {[
                  { nome: "Sessão de 5 horas", j: claude.sessao, duracao: 5 * 3600000 },
                  { nome: "Semana", j: claude.semana, duracao: 7 * 86400000 },
                ].map((l) => {
                  const tempo = l.j ? Math.round((100 * (now - (l.j.renovaEm - l.duracao))) / l.duracao) : 0;
                  const acima = l.j ? l.j.uso > tempo + 5 : false;
                  return (
                  <div className="col" key={l.nome}>
                    <h2>{l.nome}</h2>
                    {l.j ? (
                      <>
                        <p className="big">
                          {l.j.uso}%<small>renova {quandoRenova(l.j.renovaEm, now)}</small>
                        </p>
                        <Ritmo uso={l.j.uso} tempo={tempo} quente={l.j.uso >= 85 || acima} />
                        <p className={acima ? "pace__note pace__note--hot" : "pace__note"}>
                          {acima ? "Acima do ritmo" : "Dentro do ritmo"}: {l.j.uso}% usado com {Math.max(0, Math.min(100, tempo))}% do
                          período decorrido
                        </p>
                      </>
                    ) : (
                      <p className="col__note">Janela renovada. O número volta no próximo uso do Claude Code.</p>
                    )}
                  </div>
                  );
                })}
              </div>
              <p className="claude__foot">
                Atualizado {haQuantoTempo(claude.atualizadoEm, now)} pelo Claude Code
                {claude.modelo ? `, modelo ${claude.modelo}` : ""}
              </p>
            </>
          )}
        </section>
      )}

      {aba === "atalhos" && (
        <section className="view shortcuts">
          {!computador ? (
            semComputador
          ) : (
            <>
              <ul className="tiles">
                {listaAtalhos.map((a, i) => (
                  <li key={a.nome + i}>
                    <button className="tile" onClick={() => tocarAtalho(i, a.tipo)}>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d={ICONES[a.tipo] || ICONES.site} />
                      </svg>
                      <span>{textoDe("at" + i, a.nome)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {listaAtalhos.length <= 2 && (
                <p className="shortcuts__tip">
                  Para criar os seus, acrescente "atalhos" no mordomo.config.json (o passo a passo está no README).
                </p>
              )}
            </>
          )}
        </section>
      )}

      </div>
      {sheet}
      {pedidoNaTela}
    </main>
  );
}
