// Um toque curto de duas notas para avisos que pedem atenção (o Claude Code terminou ou pede você).
// O navegador só libera o som depois de um toque na tela; prepararSom() é chamado nesse toque.

type Ctx = AudioContext;
let ctx: Ctx | null = null;

function contexto(): Ctx | null {
  try {
    const AC: typeof AudioContext | undefined =
      (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function prepararSom() {
  contexto();
}

export function tocar(tipo: "pedido" | "pronto") {
  const c = contexto();
  if (!c) return;
  try {
    const notas = tipo === "pedido" ? [660, 880] : [880, 660];
    notas.forEach((freq, i) => {
      const osc = c.createOscillator();
      const vol = c.createGain();
      const t = c.currentTime + i * 0.16;
      osc.type = "sine";
      osc.frequency.value = freq;
      vol.gain.setValueAtTime(0.0001, t);
      vol.gain.linearRampToValueAtTime(0.16, t + 0.02);
      vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(vol);
      vol.connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  } catch {
    // sem som: o aviso continua na tela
  }
}
