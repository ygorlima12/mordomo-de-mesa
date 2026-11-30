// Presença: você está na mesa? Junta três sinais do computador.
//   - mouse e teclado (último toque);
//   - câmera ou microfone em uso por algum app: "em reunião";
//   - vídeo ou aula tocando no navegador ou num player de vídeo: "assistindo".
// Em reunião ou assistindo, ficar sem mexer no mouse não conta como ter saído.
// Música (Spotify e parecidos) não conta: ela continua tocando com você fora da mesa.
//
// Estados: "ativo", "reuniao", "assistindo", "ausente". Uma "pausa" é um intervalo sem nenhum
// desses sinais que durou pelo menos alguns minutos e já terminou (você voltou).
//
// Modo reunião: quando uma chamada começa, a música que estiver tocando pausa; quando a chamada
// acaba, ela volta.

const MUSICA = /spotify|deezer|tidal|music|música|groove|winamp|foobar|itunes|amazon|soundcloud|youtube music/i;

export function criarPresenca({ sistema, midia, lerAjustes, registrar }) {
  let ancora = null; // último momento em que havia sinal de você na mesa
  let estado = null;
  let desde = Date.now();
  let pausa = null;
  let musicaPausada = false;

  let motivo = "";

  // Devolve o estado ocupado e o porquê, para você conferir na tela e no mordomo.log.
  function ocupado() {
    const { emUso } = sistema.atividade();
    if (emUso.microfone || emUso.camera) {
      const apps = [...(emUso.apps || [])].slice(0, 2).join(", ");
      return { estado: "reuniao", motivo: (emUso.camera ? "câmera" : "microfone") + " em uso" + (apps ? " por " + apps : "") };
    }
    const m = midia.estado();
    if (m && m.tocando && !MUSICA.test(m.app || "") && !MUSICA.test(m.titulo || ""))
      return { estado: "assistindo", motivo: (m.app || "um app") + " tocando" + (m.titulo ? ": " + m.titulo.slice(0, 60) : "") };
    return null;
  }

  function modoReuniao(antes, agora) {
    if (!lerAjustes().modoReuniao) return;
    const m = midia.estado();
    if (agora === "reuniao" && antes !== "reuniao" && m && m.tocando && MUSICA.test(m.app || "")) {
      if (midia.comandar("alternar")) {
        musicaPausada = true;
        registrar("presenca: reuniao comecou, musica pausada");
      }
    } else if (antes === "reuniao" && agora !== "reuniao" && musicaPausada) {
      musicaPausada = false;
      if (m && !m.tocando) midia.comandar("alternar");
    }
  }

  function passo() {
    const { ultimoToque } = sistema.atividade();
    if (ultimoToque === null) {
      // sem leitura do computador: recomeça do zero quando voltar, sem inventar pausa
      estado = null;
      ancora = null;
      return;
    }
    const { ausenteMin, pausaMin } = lerAjustes();
    const agora = Date.now();
    const ocup = ocupado();
    const sinal = Math.max(ultimoToque, ocup ? agora : 0);
    const semToque = Math.round((agora - ultimoToque) / 1000);
    if (ancora !== null && sinal > ancora) {
      // voltou: o intervalo sem sinal foi uma pausa?
      if (sinal - ancora >= pausaMin * 60000) pausa = { inicio: ancora, fim: sinal };
    }
    ancora = ancora === null ? sinal : Math.max(ancora, sinal);
    const novo = ocup ? ocup.estado : agora - ancora >= ausenteMin * 60000 ? "ausente" : "ativo";
    motivo = ocup
      ? ocup.motivo
      : novo === "ausente"
      ? `sem mouse, teclado, chamada ou vídeo há ${Math.round((agora - ancora) / 60000)} min`
      : `último toque no mouse ou teclado há ${semToque < 60 ? semToque + " s" : Math.round(semToque / 60) + " min"}`;
    if (novo !== estado) {
      modoReuniao(estado, novo);
      if (estado || novo !== "ativo") registrar("presenca: " + novo + " (" + motivo + ")");
      estado = novo;
      desde = agora;
    }
  }

  setInterval(passo, 2000).unref();

  return {
    estado() {
      if (!estado) return null;
      const { ultimoToque } = sistema.atividade();
      return { estado, desde, ultimoToque, pausa, motivo, pausaMin: lerAjustes().pausaMin };
    },
  };
}
