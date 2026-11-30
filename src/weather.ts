// Clima pelo Open-Meteo (gratuito, sem chave). Se a rede falhar, o mordomo segue sem clima.
import { useEffect, useState } from "react";

export type Weather = { temp: number; max: number; rain: number; label: string };

const labels: [number[], string][] = [
  [[0], "Céu limpo"],
  [[1, 2], "Poucas nuvens"],
  [[3], "Nublado"],
  [[45, 48], "Neblina"],
  [[51, 53, 55, 56, 57], "Garoa"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "Chuva"],
  [[71, 73, 75, 77, 85, 86], "Neve"],
  [[95, 96, 99], "Tempestade"],
];

const labelFor = (code: number) => {
  const found = labels.find(([codes]) => codes.indexOf(code) >= 0);
  return found ? found[1] : "Tempo instável";
};

export function useWeather(lat: number, lon: number) {
  const [weather, setWeather] = useState<Weather | null>(null);

  useEffect(() => {
    let alive = true;
    const fetchNow = () => {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        `&current=temperature_2m,weather_code&daily=temperature_2m_max,precipitation_probability_max` +
        `&timezone=auto&forecast_days=1`;
      fetch(url)
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d) => {
          if (!alive) return;
          setWeather({
            temp: Math.round(d.current.temperature_2m),
            max: Math.round(d.daily.temperature_2m_max[0]),
            rain: Math.round(d.daily.precipitation_probability_max[0] || 0),
            label: labelFor(d.current.weather_code),
          });
        })
        .catch(() => {
          // mantém o último valor conhecido
        });
    };
    fetchNow();
    const id = window.setInterval(fetchNow, 30 * 60 * 1000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [lat, lon]);

  return weather;
}
