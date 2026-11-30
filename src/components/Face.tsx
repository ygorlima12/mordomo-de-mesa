import type { Mood } from "../phrases";

// A presença do mordomo: dois olhos luminosos que mudam de forma conforme o estado.
export default function Face({ mood }: { mood: Mood }) {
  return (
    <div className={`face face--${mood}`} role="img" aria-label="Mordomo">
      <span className="face__eye" />
      <span className="face__eye" />
    </div>
  );
}
