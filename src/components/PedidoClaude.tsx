import { useState } from "react";
import type { PedidoClaude as Pedido, RespostaClaude } from "../computador";

type Props = {
  pedido: Pedido;
  total: number;
  responder: (id: string, resposta: RespostaClaude) => Promise<boolean>;
};

// Um pedido do Claude Code no tablet: permissão, aprovação de plano ou perguntas, uma de cada vez.
export default function PedidoClaude({ pedido, total, responder }: Props) {
  const [passo, setPasso] = useState(0);
  const [respostas, setRespostas] = useState<Record<string, string | string[]>>({});
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [situacao, setSituacao] = useState<"" | "enviando" | "erro">("");

  const enviar = (resposta: RespostaClaude) => {
    setSituacao("enviando");
    responder(pedido.id, resposta).then((ok) => setSituacao(ok ? "enviando" : "erro"));
  };

  const perguntas = pedido.perguntas || [];
  const atual = perguntas[passo];

  // escolheu numa pergunta: guarda e vai para a próxima, ou envia tudo na última
  const escolher = (valor: string | string[]) => {
    const todas = { ...respostas, [atual.question]: valor };
    setRespostas(todas);
    setMarcadas([]);
    if (passo + 1 < perguntas.length) setPasso(passo + 1);
    else enviar({ acao: "responder", respostas: todas });
  };

  const pc = (
    <button type="button" className="btn btn--quiet" onClick={() => enviar({ acao: "pc" })}>
      Responder no computador
    </button>
  );

  let titulo = "";
  let corpo = null;
  let acoes = null;

  if (pedido.tipo === "permissao") {
    titulo = `Claude quer ${pedido.acao || "usar uma ferramenta"}`;
    corpo = (
      <>
        {pedido.descricao && <p className="ask__desc">{pedido.descricao}</p>}
        {pedido.detalhe && <pre className="ask__code">{pedido.detalhe}</pre>}
      </>
    );
    acoes = (
      <>
        {pc}
        <span className="ask__gap" />
        <button type="button" className="btn btn--quiet" onClick={() => enviar({ acao: "negar" })}>
          Negar
        </button>
        <button type="button" className="btn" onClick={() => enviar({ acao: "permitir" })}>
          Permitir
        </button>
      </>
    );
  } else if (pedido.tipo === "plano") {
    titulo = "Aprovar o plano?";
    corpo = <div className="ask__plan">{pedido.texto}</div>;
    acoes = (
      <>
        {pc}
        <span className="ask__gap" />
        <button type="button" className="btn btn--quiet" onClick={() => enviar({ acao: "negar" })}>
          Recusar
        </button>
        <button type="button" className="btn" onClick={() => enviar({ acao: "permitir" })}>
          Aprovar
        </button>
      </>
    );
  } else if (atual) {
    titulo = atual.question;
    corpo = (
      <ul className="opts">
        {atual.options.map((o) => {
          const ligada = marcadas.indexOf(o.label) >= 0;
          return (
            <li key={o.label}>
              <button
                type="button"
                className={ligada ? "opt opt--on" : "opt"}
                aria-pressed={atual.multiSelect ? ligada : undefined}
                onClick={() =>
                  atual.multiSelect
                    ? setMarcadas(ligada ? marcadas.filter((m) => m !== o.label) : [...marcadas, o.label])
                    : escolher(o.label)
                }
              >
                <strong>{o.label}</strong>
                {o.description && <span>{o.description}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    );
    acoes = (
      <>
        {pc}
        <span className="ask__gap" />
        {passo > 0 && (
          <button type="button" className="btn btn--quiet" onClick={() => setPasso(passo - 1)}>
            Voltar
          </button>
        )}
        {atual.multiSelect && (
          <button type="button" className="btn" disabled={!marcadas.length} onClick={() => escolher(marcadas)}>
            {passo + 1 < perguntas.length ? "Continuar" : "Enviar"}
          </button>
        )}
      </>
    );
  }

  const passos = perguntas.length > 1 ? `Pergunta ${passo + 1} de ${perguntas.length}` : "";
  const cabeca = [pedido.projeto, pedido.tipo === "pergunta" ? passos || (atual && atual.header) : "", total > 1 ? `${total} pedidos` : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="sheet ask" role="dialog" aria-modal="true" aria-label="Pedido do Claude Code">
      <div className="sheet__panel ask__panel">
        <p className="ask__from">
          <i aria-hidden="true" />
          Claude Code · {cabeca}
        </p>
        <h2>{titulo}</h2>
        {corpo}
        {situacao === "erro" && <p className="ask__erro">Não deu para enviar. Responda no computador</p>}
        <div className={situacao === "enviando" ? "ask__actions ask__actions--wait" : "ask__actions"}>{acoes}</div>
      </div>
    </div>
  );
}
