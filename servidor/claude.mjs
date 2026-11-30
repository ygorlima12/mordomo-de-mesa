// Limites de uso do Claude (sessão de 5 horas e semana).
// Os números chegam pela linha de status do Claude Code, que é a forma oficial de lê-los:
// o script ferramentas/limites-claude.mjs recebe os dados do Claude Code e repassa para cá.
import { readFileSync, writeFileSync } from "node:fs";

function janela(j) {
  if (!j || typeof j.used_percentage !== "number" || typeof j.resets_at !== "number") return null;
  return { uso: Math.max(0, Math.round(j.used_percentage)), renovaEm: j.resets_at * 1000 };
}

export function criarClaude({ arquivo, registrar }) {
  let dados = null;
  try {
    dados = JSON.parse(readFileSync(arquivo, "utf8"));
  } catch {
    // ainda não há dados salvos
  }

  return {
    /** Recebe o JSON da linha de status. Devolve false se não houver limites nele. */
    receber(entrada) {
      const limites = entrada && entrada.rate_limits;
      if (!limites || typeof limites !== "object") return false;
      const sessao = janela(limites.five_hour);
      const semana = janela(limites.seven_day);
      if (!sessao && !semana) return false;
      dados = {
        sessao: sessao || (dados && dados.sessao) || null,
        semana: semana || (dados && dados.semana) || null,
        modelo: entrada.model && typeof entrada.model.display_name === "string" ? entrada.model.display_name.slice(0, 40) : "",
        atualizadoEm: Date.now(),
      };
      try {
        writeFileSync(arquivo, JSON.stringify(dados));
      } catch (e) {
        registrar("claude: nao consegui salvar os limites (" + e.message + ")");
      }
      return true;
    },
    estado() {
      if (!dados) return null;
      const agora = Date.now();
      // passou da hora de renovar: o número antigo não vale mais
      const valida = (j) => (j && j.renovaEm > agora ? j : null);
      return { sessao: valida(dados.sessao), semana: valida(dados.semana), modelo: dados.modelo || "", atualizadoEm: dados.atualizadoEm };
    },
  };
}
