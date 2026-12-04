import { nomeDaFuncao } from "../hooks/useEstruturaMinisterios";

type Detalhes = Record<string, string | number | null> | null | undefined;

/**
 * Função da pessoa na área ("Violão", "Story"…), pela configuração do ministério.
 * Observações e campos extras ficam de fora: aqui é só o rótulo curto.
 */
export function funcaoDe(detalhes: Detalhes, nomeArea: string, idMinisterio?: number | null): string | null {
  if (!detalhes) return null;
  const chave = detalhes.funcao ?? detalhes.instrumento;
  if (chave == null || !String(chave).trim()) return null;
  return nomeDaFuncao(nomeArea, String(chave), idMinisterio);
}
