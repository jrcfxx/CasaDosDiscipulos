import { useSyncExternalStore } from "react";
import ministerioService, {
  type CampoMinisterio,
  type EstruturaMinisterio,
  type FuncaoMinisterio,
} from "../services/ministerioService";

/**
 * Funções e campos de cada ministério (configurados na tela "Ministérios"), guardados em memória
 * para a escala montar formulários e rótulos ("Bateria", "Story"…) sem buscar a cada tela.
 * Carrega na primeira vez que alguém usa; `recarregarEstruturas()` depois de salvar.
 */

let lista: EstruturaMinisterio[] = [];
let porNome = new Map<string, EstruturaMinisterio>();
let porId = new Map<number, EstruturaMinisterio>();
let carregado = false;
let versao = 0;
const ouvintes = new Set<() => void>();

const norm = (s: string) => s.trim().toLowerCase();

export async function recarregarEstruturas(): Promise<void> {
  try {
    lista = await ministerioService.getEstruturas();
    porNome = new Map(lista.map((m) => [norm(m.nome), m]));
    porId = new Map(lista.map((m) => [m.id_ministerio, m]));
    versao += 1;
    ouvintes.forEach((f) => f());
  } catch {
    /* sem rede: continua com o que tinha (a escala mostra a função pelo identificador) */
  }
}

/** Para quem usa os nomes fora de um componente (PDF): carrega se ainda não carregou */
export async function garantirEstruturas(): Promise<void> {
  if (carregado && versao > 0) return;
  carregado = true;
  await recarregarEstruturas();
}

function assinar(f: () => void) {
  ouvintes.add(f);
  if (!carregado) {
    carregado = true;
    recarregarEstruturas();
  }
  return () => {
    ouvintes.delete(f);
  };
}

/** Re-renderiza quando as estruturas chegam ou mudam. Devolve um número de versão. */
export function useEstruturaMinisterios(): number {
  return useSyncExternalStore(assinar, () => versao, () => versao);
}

/** Estrutura do ministério da área (pelo id; pelo nome, que é igual ao do ministério) */
export function estruturaDaArea(nomeArea: string, idMinisterio?: number | null): EstruturaMinisterio | null {
  if (idMinisterio != null && porId.has(Number(idMinisterio))) return porId.get(Number(idMinisterio)) || null;
  return porNome.get(norm(nomeArea || "")) || null;
}

/** Funções em uso no ministério (sem as arquivadas) */
export function funcoesDaArea(nomeArea: string, idMinisterio?: number | null): FuncaoMinisterio[] {
  return (estruturaDaArea(nomeArea, idMinisterio)?.funcoes || []).filter((f) => f.ativo !== false);
}

export function camposDaArea(nomeArea: string, idMinisterio?: number | null): CampoMinisterio[] {
  return estruturaDaArea(nomeArea, idMinisterio)?.campos || [];
}

/** "boas_vindas" → "Boas vindas" (quando a função não existe mais) */
export function rotuloDeChave(chave: string): string {
  const t = String(chave || "").replace(/[_-]+/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Função";
}

/** Nome da função a partir da chave gravada na escala (inclui arquivadas) */
export function nomeDaFuncao(nomeArea: string, chave: string, idMinisterio?: number | null): string {
  const f = (estruturaDaArea(nomeArea, idMinisterio)?.funcoes || []).find((x) => x.chave === chave);
  return f?.nome || rotuloDeChave(chave);
}
