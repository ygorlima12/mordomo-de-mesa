// Gráficos do mordomo: feitos para serem entendidos de relance, a um braço de distância.

const PONTOS = 60; // 2 minutos de leituras, uma a cada 2 segundos

/**
 * Tendência dos últimos 2 minutos, de 0 a 100%. A escala é sempre a mesma, então
 * uma linha alta é sempre carga alta. O ponto na ponta direita é o valor de agora.
 */
export function Tendencia({ valores, quente }: { valores: number[]; quente: boolean }) {
  const largura = 100;
  const altura = 40;
  const lista = valores.slice(-PONTOS);
  const passo = largura / (PONTOS - 1);
  // os pontos encostam à direita: com pouco histórico, a linha começa no meio
  const x = (i: number) => largura - (lista.length - 1 - i) * passo;
  const y = (v: number) => altura - (Math.max(0, Math.min(100, v)) / 100) * altura;
  const linha = lista.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join("");
  const area = lista.length > 1 ? `${linha}L${largura},${altura}L${x(0).toFixed(2)},${altura}Z` : "";
  const ultimo = lista.length ? lista[lista.length - 1] : null;

  return (
    <div className={quente ? "trend trend--hot" : "trend"} aria-hidden="true">
      <svg viewBox={`0 0 ${largura} ${altura}`} preserveAspectRatio="none">
        <line className="trend__grid" x1="0" x2={largura} y1={altura / 2} y2={altura / 2} vectorEffect="non-scaling-stroke" />
        <line className="trend__base" x1="0" x2={largura} y1={altura} y2={altura} vectorEffect="non-scaling-stroke" />
        {area && <path className="trend__area" d={area} />}
        {lista.length > 1 && <path className="trend__line" d={linha} vectorEffect="non-scaling-stroke" />}
      </svg>
      {ultimo !== null && <span className="trend__dot" style={{ top: `${100 - Math.max(0, Math.min(100, ultimo))}%` }} />}
    </div>
  );
}

/** Uma bateria desenhada: o preenchimento é a carga. */
export function Pilha({ nivel, baixa }: { nivel: number; baixa: boolean }) {
  const cheio = (22 * Math.max(0, Math.min(100, nivel))) / 100;
  return (
    <svg className={baixa ? "cell cell--low" : "cell"} viewBox="0 0 32 16" aria-hidden="true">
      <rect className="cell__body" x="1" y="1" width="26" height="14" rx="3.5" />
      <rect className="cell__cap" x="28.5" y="5" width="2.5" height="6" rx="1" />
      {cheio > 0 && <rect className="cell__fill" x="3" y="3" width={Math.max(1.5, cheio)} height="10" rx="1.8" />}
    </svg>
  );
}

/**
 * Uso de um limite com a marca do ritmo: a marca mostra quanto do período já passou.
 * Preenchimento antes da marca = sobrando; depois da marca = gastando mais rápido que o tempo.
 */
export function Ritmo({ uso, tempo, quente }: { uso: number; tempo: number; quente: boolean }) {
  return (
    <div className={quente ? "pace pace--hot" : "pace"} aria-hidden="true">
      <div className="pace__fill" style={{ transform: `scaleX(${Math.max(0, Math.min(100, uso)) / 100})` }} />
      <div className="pace__mark" style={{ left: `${Math.max(0, Math.min(100, tempo))}%` }} />
    </div>
  );
}
