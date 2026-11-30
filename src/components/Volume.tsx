import { useRef, useState } from "react";
import type { Som } from "../computador";

type Props = { som: Som; aoMudar: (volume: number) => void; aoSilenciar: () => void };

// Volume do computador, fixo ao lado do microfone: toque no alto-falante para silenciar,
// arraste a barra para os lados ou toque num ponto dela.
export default function Volume({ som, aoMudar, aoSilenciar }: Props) {
  const trilho = useRef<HTMLDivElement>(null);
  const [arrastando, setArrastando] = useState(false);

  const valorEm = (x: number) => {
    const r = trilho.current ? trilho.current.getBoundingClientRect() : null;
    if (!r || r.width <= 0) return som.volume;
    return Math.round(Math.max(0, Math.min(1, (x - r.left) / r.width)) * 100);
  };

  const nivel = som.mudo ? 0 : som.volume;

  return (
    <div className={som.mudo ? "vol vol--off" : "vol"}>
      <button className="vol__mute" onClick={aoSilenciar} aria-label={som.mudo ? "Ativar o som" : "Silenciar o computador"}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
          {som.mudo ? (
            <path className="vol__line" d="M16 9.5l5 5M21 9.5l-5 5" />
          ) : (
            <path className="vol__line" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
          )}
        </svg>
      </button>
      <div
        ref={trilho}
        className={arrastando ? "vol__track vol__track--drag" : "vol__track"}
        role="slider"
        tabIndex={0}
        aria-label="Volume do computador"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={som.volume}
        aria-valuetext={som.mudo ? "Mudo" : `${som.volume}%`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setArrastando(true);
          aoMudar(valorEm(e.clientX));
        }}
        onPointerMove={(e) => {
          if (arrastando) aoMudar(valorEm(e.clientX));
        }}
        onPointerUp={() => setArrastando(false)}
        onPointerCancel={() => setArrastando(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowRight") aoMudar(Math.min(100, som.volume + 5));
          else if (e.key === "ArrowDown" || e.key === "ArrowLeft") aoMudar(Math.max(0, som.volume - 5));
          else return;
          e.preventDefault();
        }}
      >
        <div className="vol__rail">
          <div className="vol__fill" style={{ transform: `scaleX(${nivel / 100})` }} />
        </div>
      </div>
      <span className="vol__pct">{som.mudo ? "Mudo" : `${som.volume}%`}</span>
    </div>
  );
}
