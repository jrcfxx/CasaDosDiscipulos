const DURACAO_PADRAO_MIN = 120;

/** "2026-12-04T19:30" → minutos desde 1970 (hora local, sem fuso) ou null se incompleto */
function emMinutos(valor: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(valor || "");
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 60000;
}

const dois = (n: number) => String(n).padStart(2, "0");

/**
 * Término sugerido ao escolher o início: mesmo dia, mantendo a duração que já existia
 * (ou 2 horas). Nunca passa para o dia seguinte: no máximo 23:59 do mesmo dia.
 */
export function terminoSugerido(novoInicio: string, inicioAnterior: string, fimAtual: string): string {
  const ini = emMinutos(novoInicio);
  if (ini === null) return fimAtual;
  const iniAnt = emMinutos(inicioAnterior);
  const fim = emMinutos(fimAtual);
  const duracao = iniAnt !== null && fim !== null && fim > iniAnt ? fim - iniAnt : DURACAO_PADRAO_MIN;
  const fimDoDia = ini - (ini % 1440) + 1439;
  const sugerido = Math.min(ini + duracao, fimDoDia);
  if (sugerido <= ini) return fimAtual; // início às 23:59: deixa a pessoa escolher
  const d = new Date(sugerido * 60000);
  return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}T${dois(d.getUTCHours())}:${dois(d.getUTCMinutes())}`;
}
