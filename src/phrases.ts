// As falas do mordomo. Tom: amigável e sóbrio, curto, de relance.

export type Mood = "calm" | "cheer" | "alert" | "focus" | "sleep";

const pick = (list: string[], seed: number) => list[Math.abs(Math.floor(seed)) % list.length];

export function greeting(now: Date, name: string) {
  const h = now.getHours();
  if (h < 12) return `Bom dia, ${name}. Que tal começar com um copo d'água?`;
  if (h < 18) return `Boa tarde, ${name}. Estou por aqui se precisar.`;
  return `Boa noite, ${name}. Ainda por aqui?`;
}

const calm = [
  "Tudo sob controle na sua mesa.",
  "Seguimos. Sem pressa e sem pausa.",
  "De olho na água e no relógio para você.",
  "Trabalhe tranquilo, eu cuido do resto.",
];

export const calmLine = (now: number) => pick(calm, now / 600000);

export const alertLine = (minutes: number) => {
  const tempo = `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  return pick([`Faz ${tempo} sentado. Hora de esticar as pernas.`, `${tempo} sem levantar. Uma pausa rápida faz bem.`], minutes / 5);
};

export const focusLine = "Modo foco ativo. Sem distrações por aqui.";
export const sleepLine = "Expediente encerrado. O resto fica para amanhã.";

export const waterLine = (count: number, goal: number) =>
  count >= goal
    ? "Meta de água do dia concluída."
    : pick(["Boa. Mais um copo registrado.", "Registrado. Continue assim.", "Anotado, hidratação em dia."], count);

export const stoodLine = "Boa pausa. Eu fico de olho na mesa.";
export const satLine = "Bem-vindo de volta. Cronômetro zerado.";
export const focusDoneLine = "Bloco de foco concluído. Bom trabalho.";
