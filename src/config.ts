// Configurações do mordomo e estado do dia, guardados no próprio aparelho.

export type Settings = {
  userName: string;
  butlerName: string;
  waterGoal: number; // copos por dia
  sitLimitMin: number; // minutos sentado até o aviso
  workStart: string; // "HH:MM"
  workEnd: string; // "HH:MM"
  city: string;
  lat: number;
  lon: number;
  codigoTablet: string; // o "codigoDoTablet" do mordomo.config.json: libera o Claude Code neste aparelho
};

export const defaultSettings: Settings = {
  userName: "Chefe",
  butlerName: "Jarbas",
  waterGoal: 8,
  sitLimitMin: 50,
  workStart: "08:00",
  workEnd: "18:00",
  city: "Brasília",
  lat: -15.79,
  lon: -47.88,
  codigoTablet: "",
};

export type Day = {
  date: string; // AAAA-MM-DD
  water: number;
  standUps: number;
  focusDone: number;
  sitSince: number | null; // quando sentou (ms); null = fora da mesa
  away: boolean; // levantou e ainda não voltou
  awaySince: number | null; // quando saiu (ms), para saber se você mexeu no computador depois
  pausaVista: number; // fim da última pausa curta já contada (ms)
  overtimeUntil: number; // "ainda estou trabalhando" vale até aqui (ms)
};

export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const newDay = (d: Date): Day => ({
  date: dateKey(d),
  water: 0,
  standUps: 0,
  focusDone: 0,
  sitSince: null,
  away: false,
  awaySince: null,
  pausaVista: 0,
  overtimeUntil: 0,
});

export type Focus = { endsAt: number; minutes: number } | null;

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem("mordomo:" + key);
    if (!raw) return fallback;
    const value = JSON.parse(raw);
    return fallback && typeof fallback === "object" && !Array.isArray(fallback)
      ? { ...fallback, ...value }
      : value;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem("mordomo:" + key, JSON.stringify(value));
  } catch {
    // sem armazenamento disponível: o app segue funcionando só em memória
  }
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

export function isWorkTime(now: Date, s: Settings) {
  const m = now.getHours() * 60 + now.getMinutes();
  return m >= toMinutes(s.workStart) && m < toMinutes(s.workEnd);
}
