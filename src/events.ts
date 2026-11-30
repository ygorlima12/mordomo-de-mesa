// Canal único de eventos do mordomo.
// Hoje quem emite é o toque na tela e o teclado. Na fase 2, o ESP32 entra aqui:
// basta um cliente MQTT chamar emit("agua"), emit("sentou") ou emit("levantou").

export type MordomoEvent = "agua" | "sentou" | "levantou";

type Listener = (event: MordomoEvent) => void;
const listeners = new Set<Listener>();

export function emit(event: MordomoEvent) {
  listeners.forEach((fn) => fn(event));
}

export function on(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// Atalhos para testar no computador, fazendo o papel dos botões físicos.
const keys: Record<string, MordomoEvent> = { a: "agua", s: "sentou", l: "levantou" };

export function bindKeyboard() {
  const handler = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && /input|select|textarea/i.test(target.tagName)) return;
    const event = keys[e.key.toLowerCase()];
    if (event) emit(event);
  };
  window.addEventListener("keydown", handler);
  return () => window.removeEventListener("keydown", handler);
}
