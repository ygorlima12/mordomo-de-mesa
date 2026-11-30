// Dados do computador: processador, memória e, quando existe, a placa de vídeo NVIDIA.
import os from "node:os";
import { execFile } from "node:child_process";

function amostra() {
  let ocioso = 0;
  let total = 0;
  for (const nucleo of os.cpus()) {
    for (const t of Object.values(nucleo.times)) total += t;
    ocioso += nucleo.times.idle;
  }
  return { ocioso, total };
}

export function criarPc({ registrar }) {
  const estado = { cpu: null, memoria: null, memoriaUsadaGb: null, memoriaTotalGb: null, gpu: null, gpuTemp: null };
  // últimos 2 minutos, uma leitura a cada 2 segundos, para os gráficos de tendência
  const PONTOS = 60;
  const historico = { cpu: [], memoria: [], gpu: [] };
  const guardar = (lista, valor) => {
    if (valor === null) return;
    lista.push(valor);
    if (lista.length > PONTOS) lista.shift();
  };
  let anterior = amostra();

  setInterval(() => {
    const atual = amostra();
    const total = atual.total - anterior.total;
    if (total > 0) estado.cpu = Math.round(100 * (1 - (atual.ocioso - anterior.ocioso) / total));
    anterior = atual;
    const mem = os.totalmem();
    const usada = mem - os.freemem();
    estado.memoria = Math.round((100 * usada) / mem);
    estado.memoriaUsadaGb = Math.round((usada / 2 ** 30) * 10) / 10;
    estado.memoriaTotalGb = Math.round((mem / 2 ** 30) * 10) / 10;
    guardar(historico.cpu, estado.cpu);
    guardar(historico.memoria, estado.memoria);
    guardar(historico.gpu, estado.gpu);
  }, 2000).unref();

  // nvidia-smi vem com o driver da NVIDIA; sem ele, a placa de vídeo fica de fora
  let temGpu = true;
  function lerGpu() {
    if (!temGpu) return;
    execFile(
      "nvidia-smi",
      ["--query-gpu=utilization.gpu,temperature.gpu", "--format=csv,noheader,nounits"],
      { timeout: 4000, windowsHide: true },
      (erro, saida) => {
        if (erro) {
          if (erro.code === "ENOENT") {
            temGpu = false;
            registrar("pc: nvidia-smi nao encontrado, sem dados da placa de video");
          }
          estado.gpu = null;
          estado.gpuTemp = null;
          return;
        }
        const [uso, temp] = String(saida).trim().split("\n")[0].split(",").map((v) => parseInt(v, 10));
        estado.gpu = isNaN(uso) ? null : uso;
        estado.gpuTemp = isNaN(temp) ? null : temp;
      }
    );
  }
  lerGpu();
  setInterval(lerGpu, 5000).unref();

  return {
    estado: () => ({
      ...estado,
      historico: { cpu: historico.cpu.slice(), memoria: historico.memoria.slice(), gpu: historico.gpu.slice() },
    }),
  };
}
