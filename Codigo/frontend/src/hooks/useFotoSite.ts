import { useSyncExternalStore } from "react";
import api from "../services/apiClient";
import { ASSETS_BASE } from "../config/api";
import { LUGAR_POR_CHAVE, type ChaveFoto } from "../config/fotosSite";

/** Foto trocada pela administração (a API devolve só os lugares trocados) */
export interface FotoTrocada {
  url: string;
  foco_x: number;
  foco_y: number;
  descricao: string | null;
  versao?: number;
}
type Mapa = Partial<Record<ChaveFoto, FotoTrocada>>;

const CHAVE_CACHE = "fotos_site_v1";

function lerCache(): Mapa {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_CACHE) || "{}") as Mapa;
  } catch {
    return {};
  }
}

// Começa com a última lista vista neste navegador (sem "piscar" a foto antiga) e atualiza em seguida
let mapa: Mapa = lerCache();
let carregado = false;
const ouvintes = new Set<() => void>();

/** Busca a lista no servidor (uma vez por carregamento do site, ou de novo depois de salvar) */
export async function recarregarFotosSite(): Promise<void> {
  try {
    const { data } = await api.get<Mapa>("/fotos-site");
    mapa = data && typeof data === "object" ? data : {};
    try {
      localStorage.setItem(CHAVE_CACHE, JSON.stringify(mapa));
    } catch {
      /* navegador sem armazenamento: só não guarda */
    }
    ouvintes.forEach((f) => f());
  } catch {
    /* sem rede ou API fora: fica com as fotos originais/guardadas */
  }
}

function assinar(f: () => void) {
  ouvintes.add(f);
  if (!carregado) {
    carregado = true;
    recarregarFotosSite();
  }
  return () => ouvintes.delete(f);
}

const fotoAbsoluta = (url: string) => (/^https?:\/\//.test(url) ? url : `${ASSETS_BASE}${url}`);

/**
 * Foto de um lugar do site: a escolhida pela administração ou a original do sistema.
 * `estilo` já vem pronto para o painel (imagem + enquadramento pelo ponto de interesse).
 */
export function useFotoSite(chave: ChaveFoto) {
  const atual = useSyncExternalStore(assinar, () => mapa[chave], () => undefined);
  const lugar = LUGAR_POR_CHAVE[chave];
  const url = atual ? fotoAbsoluta(atual.url) : lugar.padrao;
  const [x, y] = atual ? [atual.foco_x, atual.foco_y] : lugar.focoPadrao;
  return {
    url,
    descricao: atual?.descricao ?? null,
    estilo: { backgroundImage: `url(${url})`, backgroundPosition: `${x}% ${y}%` } as React.CSSProperties,
  };
}
