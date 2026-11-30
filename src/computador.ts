// O que vem do servidor que roda no computador: processador, memória, música e agenda.
// Se o computador estiver desligado, o app segue funcionando sem essas partes.
import { useCallback, useEffect, useRef, useState } from "react";
import { defaultSettings, load, type Settings } from "./config";

export type Pc = {
  cpu: number | null;
  memoria: number | null;
  memoriaUsadaGb: number | null;
  memoriaTotalGb: number | null;
  gpu: number | null;
  gpuTemp: number | null;
  historico?: { cpu: number[]; memoria: number[]; gpu: number[] };
};

export type Midia = { tocando: boolean; titulo: string; artista: string; app: string };

export type Compromisso = { titulo: string; inicio: number; fim: number; diaInteiro: boolean; local: string; link?: string };

export type JanelaClaude = { uso: number; renovaEm: number };

export type LimitesClaude = {
  sessao: JanelaClaude | null;
  semana: JanelaClaude | null;
  modelo: string;
  atualizadoEm: number;
};

export type Som = { volume: number; mudo: boolean };
export type Dispositivo = { nome: string; bateria: number };

export type Atalho = { nome: string; tipo: "reuniao" | "bloquear" | "recorte" | "site" | "pasta" | "fluxo" | "passos" };

// Você está na mesa? Mouse e teclado, câmera ou microfone em uso (reunião) e vídeo tocando.
export type Presenca = {
  estado: "ativo" | "reuniao" | "assistindo" | "ausente";
  desde: number;
  ultimoToque: number | null;
  pausa: { inicio: number; fim: number } | null;
  motivo?: string;
  pausaMin: number;
};

// Claude Code: o que está acontecendo em cada conversa e os pedidos que esperam resposta no tablet.
export type SessaoClaudeCode = {
  id: string;
  projeto: string;
  estado: "trabalhando" | "terminou" | "esperando" | "no-computador" | "pergunta" | "permissao";
  resumo: string;
  desde: number;
};

export type PerguntaClaude = {
  question: string;
  header: string;
  options: { label: string; description: string }[];
  multiSelect: boolean;
};

export type PedidoClaude = {
  id: string;
  projeto: string;
  criadoEm: number;
  tipo: "pergunta" | "plano" | "permissao";
  perguntas?: PerguntaClaude[];
  texto?: string;
  ferramenta?: string;
  acao?: string;
  detalhe?: string;
  descricao?: string;
};

export type RespostaClaude =
  | { acao: "permitir" | "negar" | "pc" }
  | { acao: "responder"; respostas: Record<string, string | string[]> };

export type Computador = {
  pc: Pc;
  pareado?: boolean;
  ultimaReuniao?: { link: string; em: number } | null;
  presenca?: Presenca | null;
  claudeCode?: { sessoes: SessaoClaudeCode[]; pedidos: PedidoClaude[] } | null;
  microfone?: { mudo: boolean } | null;
  atalhos?: Atalho[];
  som?: Som | null;
  dispositivos?: Dispositivo[];
  midia: Midia | null;
  claude?: LimitesClaude | null;
  agenda: { configurada: boolean; erro: string; dias?: number; proximos: Compromisso[] };
};

export type AcaoMidia = "alternar" | "proxima" | "anterior";
export type AcaoSom = "mais" | "menos" | "mudo";

// Em `npm run dev` o app sai da porta 5173 e o servidor fica na 4173.
const base = window.location.port === "5173" ? `http://${window.location.hostname}:4173` : "";

// O código do tablet (ajustes) vai em todas as chamadas: sem ele, o Claude Code fica de fora.
function cabecalhos(json: boolean) {
  const h: Record<string, string> = {};
  const codigo = load<Settings>("settings", defaultSettings).codigoTablet;
  if (codigo) h["X-Mordomo-Codigo"] = codigo;
  if (json) h["Content-Type"] = "application/json";
  return h;
}

function buscar(caminho: string, metodo: "GET" | "POST", corpo?: unknown, espera = 4000) {
  const controle = typeof AbortController !== "undefined" ? new AbortController() : null;
  const tempo = window.setTimeout(() => controle && controle.abort(), espera);
  return fetch(base + caminho, {
    method: metodo,
    headers: cabecalhos(corpo !== undefined),
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    signal: controle ? controle.signal : undefined,
  }).then(
    (r) => {
      window.clearTimeout(tempo);
      return r;
    },
    (e) => {
      window.clearTimeout(tempo);
      throw e;
    }
  );
}

export function useComputador() {
  const [dados, setDados] = useState<Computador | null>(null);
  // depois de mexer no volume, por 2 segundos vale o que está na tela, não a leitura antiga
  const somLocal = useRef<{ som: Som; ate: number } | null>(null);
  const envio = useRef<{ timer: number; ultimo: number; pendente: number | null }>({ timer: 0, ultimo: -1, pendente: null });

  const atualizar = useCallback(() => {
    return buscar("/api/estado", "GET")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: Computador) => {
        if (d && d.pc && d.agenda) {
          const local = somLocal.current;
          setDados(local && Date.now() < local.ate && d.som ? { ...d, som: local.som } : d);
        }
        return true;
      })
      .catch(() => false);
  }, []);

  useEffect(() => {
    let vivo = true;
    let falhas = 0;
    const rodar = () => {
      atualizar().then((ok) => {
        if (!vivo) return;
        falhas = ok ? 0 : falhas + 1;
        // três falhas seguidas: considera o computador fora do ar
        if (falhas >= 3) setDados(null);
      });
    };
    rodar();
    const id = window.setInterval(rodar, 2500);
    return () => {
      vivo = false;
      window.clearInterval(id);
    };
  }, [atualizar]);

  const comandar = useCallback(
    (acao: AcaoMidia) => {
      // mostra a troca de tocar/pausar na hora, sem esperar o computador responder
      if (acao === "alternar") {
        setDados((d) => (d && d.midia ? { ...d, midia: { ...d.midia, tocando: !d.midia.tocando } } : d));
      }
      buscar("/api/midia/" + acao, "POST")
        .then(() => window.setTimeout(atualizar, 900))
        .catch(() => {});
    },
    [atualizar]
  );

  const mostrarSom = useCallback((novo: (s: Som) => Som) => {
    setDados((d) => {
      if (!d || !d.som) return d;
      const som = novo(d.som);
      somLocal.current = { som, ate: Date.now() + 2000 };
      return { ...d, som };
    });
  }, []);

  const ajustarSom = useCallback(
    (acao: AcaoSom) => {
      mostrarSom((s) =>
        acao === "mudo"
          ? { ...s, mudo: !s.mudo }
          : { volume: Math.max(0, Math.min(100, s.volume + (acao === "mais" ? 5 : -5))), mudo: acao === "mais" ? false : s.mudo }
      );
      buscar("/api/som/" + acao, "POST").catch(() => {});
    },
    [mostrarSom]
  );

  // Arrastar a barra gera muitos valores: envia no máximo um a cada 150 ms, e sempre o último.
  const definirVolume = useCallback(
    (valor: number) => {
      mostrarSom(() => ({ volume: valor, mudo: false }));
      const e = envio.current;
      e.pendente = valor;
      const enviar = () => {
        if (e.pendente !== null && e.pendente !== e.ultimo) {
          e.ultimo = e.pendente;
          buscar("/api/som/volume/" + e.pendente, "POST").catch(() => {});
        }
        e.pendente = null;
      };
      if (!e.timer) {
        enviar();
        e.timer = window.setTimeout(function seguir() {
          if (e.pendente !== null) {
            enviar();
            e.timer = window.setTimeout(seguir, 150);
          } else {
            e.timer = 0;
          }
        }, 150);
      }
    },
    [mostrarSom]
  );

  const alternarMicrofone = useCallback(() => {
    setDados((d) => (d && d.microfone ? { ...d, microfone: { mudo: !d.microfone.mudo } } : d));
    buscar("/api/microfone", "POST")
      .then(() => window.setTimeout(atualizar, 700))
      .catch(() => {});
  }, [atualizar]);

  /** Responde se o computador aceitou (para o botão mostrar "Feito" ou "Não deu"). */
  const acionar = useCallback(
    (caminho: string) =>
      buscar(caminho, "POST").then(
        (r) => r.ok,
        () => false
      ),
    []
  );

  const entrarReuniao = useCallback((inicio: number) => acionar("/api/reuniao/" + inicio), [acionar]);
  // A nova reunião demora alguns segundos (o navegador abre e a sala nasce) e devolve o link.
  const executarAtalho = useCallback(
    (indice: number): Promise<{ ok: boolean; link?: string }> =>
      buscar("/api/atalho/" + indice, "POST", undefined, 65000).then(
        (r) =>
          r.status === 200
            ? r.json().then(
                (d: { link?: string }) => ({ ok: true, link: d && d.link }),
                () => ({ ok: true })
              )
            : { ok: r.ok },
        () => ({ ok: false })
      ),
    []
  );

  const responderClaude = useCallback(
    (id: string, resposta: RespostaClaude) =>
      buscar("/api/claude-code/responder/" + id, "POST", resposta).then(
        (r) => {
          window.setTimeout(atualizar, 300);
          return r.ok;
        },
        () => false
      ),
    [atualizar]
  );

  return { dados, comandar, ajustarSom, definirVolume, alternarMicrofone, entrarReuniao, executarAtalho, responderClaude };
}

// ---------- agenda em texto ----------

const DIA = 86400000;

const hora = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const inicioDoDia = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

// Quantos dias de calendário separam `ms` de hoje (0 = hoje, 1 = amanhã...).
const diasAte = (ms: number, agora: number) => Math.round((inicioDoDia(ms) - inicioDoDia(agora)) / DIA);

/** "Hoje", "Amanhã" ou "Quarta-feira, 25 de novembro". */
export function rotuloDoDia(ms: number, agora: number) {
  const n = diasAte(ms, agora);
  if (n <= 0) return "Hoje";
  if (n === 1) return "Amanhã";
  const texto = new Date(ms).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** O próximo compromisso com hora marcada (os de dia inteiro ficam de fora). */
export function proximoCompromisso(lista: Compromisso[], agora: number) {
  return lista.filter((c) => !c.diaInteiro && c.fim > agora)[0] || null;
}

/** Vale para a tela inicial: só fala de compromissos de hoje e de amanhã. */
export const ehAteAmanha = (c: Compromisso, agora: number) => diasAte(c.inicio, agora) <= 1;

export function textoDoCompromisso(c: Compromisso, agora: number) {
  if (c.inicio <= agora) return `Agora: ${c.titulo}, até ${hora(c.fim)}`;
  const minutos = Math.ceil((c.inicio - agora) / 60000);
  if (minutos <= 60) return `Em ${minutos} min: ${c.titulo}`;
  const n = diasAte(c.inicio, agora);
  return `${n <= 0 ? "" : rotuloDoDia(c.inicio, agora) + ", "}${hora(c.inicio)}: ${c.titulo}`;
}

/** A reunião com link que está para começar (5 minutos antes) ou em andamento. */
export function reuniaoAgora(lista: Compromisso[], agora: number) {
  return lista.filter((c) => !c.diaInteiro && c.link && agora >= c.inicio - 5 * 60000 && agora < c.fim)[0] || null;
}

/** Fala do mordomo quando um compromisso está chegando (10 minutos antes até 2 depois). */
export function avisoDeCompromisso(c: Compromisso | null, agora: number) {
  if (!c) return null;
  const falta = c.inicio - agora;
  if (falta > 10 * 60000 || falta < -2 * 60000) return null;
  if (falta <= 0) return `Começando agora: ${c.titulo}.`;
  const minutos = Math.ceil(falta / 60000);
  return `Em ${minutos} ${minutos === 1 ? "minuto" : "minutos"}: ${c.titulo}.`;
}

/** Hora na lista da agenda: "14:00", "Agora" ou "Dia inteiro". */
export function horaDoCompromisso(c: Compromisso, agora: number) {
  if (c.diaInteiro) return "Dia inteiro";
  if (c.inicio <= agora) return "Agora";
  return hora(c.inicio);
}

/** Quando, em poucas palavras: "Agora", "Em 12 min", "15:30" ou "Amanhã, 09:00". */
export function quandoCurto(c: Compromisso, agora: number) {
  if (c.diaInteiro) return "Dia inteiro";
  if (c.inicio <= agora) return "Agora";
  const minutos = Math.ceil((c.inicio - agora) / 60000);
  if (minutos <= 60) return `Em ${minutos} min`;
  const n = diasAte(c.inicio, agora);
  return n <= 0 ? hora(c.inicio) : `${rotuloDoDia(c.inicio, agora)}, ${hora(c.inicio)}`;
}

export const ateQuando = (c: Compromisso) => (c.diaInteiro ? "" : `até ${hora(c.fim)}`);

/** Separa a lista por dia, na ordem. O que já começou entra em "Hoje". */
export function agruparPorDia(lista: Compromisso[], agora: number) {
  const grupos: { dia: number; rotulo: string; itens: Compromisso[] }[] = [];
  for (const c of lista) {
    const dia = inicioDoDia(Math.max(c.inicio, agora));
    let grupo = grupos.filter((g) => g.dia === dia)[0];
    if (!grupo) {
      grupo = { dia, rotulo: rotuloDoDia(dia, agora), itens: [] };
      grupos.push(grupo);
    }
    grupo.itens.push(c);
  }
  return grupos.sort((a, b) => a.dia - b.dia);
}

// ---------- limites do Claude em texto ----------

/** "às 18:40" no mesmo dia, "amanhã às 09:00" ou "quinta-feira às 14:00". */
export function quandoRenova(ms: number, agora: number) {
  const n = diasAte(ms, agora);
  if (n <= 0) return `às ${hora(ms)}`;
  if (n === 1) return `amanhã às ${hora(ms)}`;
  return `${new Date(ms).toLocaleDateString("pt-BR", { weekday: "long" })} às ${hora(ms)}`;
}

export function haQuantoTempo(ms: number, agora: number) {
  const min = Math.max(0, Math.floor((agora - ms) / 60000));
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return `há ${d} ${d === 1 ? "dia" : "dias"}`;
}
