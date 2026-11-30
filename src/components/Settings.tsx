import { useState } from "react";
import type { Settings as SettingsType } from "../config";

type Props = {
  value: SettingsType;
  onSave: (s: SettingsType) => void;
  onClose: () => void;
};

export default function Settings({ value, onSave, onClose }: Props) {
  const [form, setForm] = useState(value);
  const set = <K extends keyof SettingsType>(key: K, v: SettingsType[K]) => setForm({ ...form, [key]: v });
  const num = (v: string, min: number, fallback: number) => {
    const n = Number(v.replace(",", "."));
    return isNaN(n) ? fallback : Math.max(min, n);
  };

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Ajustes do mordomo">
      <form
        className="sheet__panel"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(form);
        }}
      >
        <h2>Ajustes</h2>

        <div className="sheet__grid">
          <label>
            Seu nome
            <input value={form.userName} onChange={(e) => set("userName", e.target.value)} />
          </label>
          <label>
            Nome do mordomo
            <input value={form.butlerName} onChange={(e) => set("butlerName", e.target.value)} />
          </label>
          <label>
            Meta de água (copos)
            <input
              type="number"
              min={1}
              max={20}
              value={form.waterGoal}
              onChange={(e) => set("waterGoal", Math.round(num(e.target.value, 1, 8)))}
            />
          </label>
          <label>
            Aviso de levantar (minutos)
            <input
              type="number"
              min={1}
              max={180}
              value={form.sitLimitMin}
              onChange={(e) => set("sitLimitMin", Math.round(num(e.target.value, 1, 50)))}
            />
          </label>
          <label>
            Início do expediente
            <input type="time" value={form.workStart} onChange={(e) => set("workStart", e.target.value)} />
          </label>
          <label>
            Fim do expediente
            <input type="time" value={form.workEnd} onChange={(e) => set("workEnd", e.target.value)} />
          </label>
          <label>
            Cidade
            <input value={form.city} onChange={(e) => set("city", e.target.value)} />
          </label>
          <label>
            Código do tablet (Claude Code)
            <input
              inputMode="numeric"
              maxLength={6}
              placeholder="6 números"
              value={form.codigoTablet}
              onChange={(e) => set("codigoTablet", e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </label>
          <label className="sheet__pair">
            Latitude e longitude (para o clima)
            <span>
              <input
                inputMode="decimal"
                value={form.lat}
                onChange={(e) => set("lat", num(e.target.value, -90, form.lat))}
              />
              <input
                inputMode="decimal"
                value={form.lon}
                onChange={(e) => set("lon", num(e.target.value, -180, form.lon))}
              />
            </span>
          </label>
        </div>

        <div className="sheet__actions">
          <button type="button" className="btn btn--quiet" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn">
            Salvar ajustes
          </button>
        </div>
      </form>
    </div>
  );
}
