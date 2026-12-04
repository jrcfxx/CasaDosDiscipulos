import api from "./apiClient";
import { getErrorMessage } from "../utils/errorUtils";
import type { ChaveFoto } from "../config/fotosSite";

export interface FotoAnterior {
  id: number;
  url: string;
  foco_x: number;
  foco_y: number;
  descricao: string | null;
  usada_ate: string;
}

export interface LugarAdmin {
  chave: ChaveFoto;
  nome: string;
  personalizada: boolean;
  url: string | null;
  foco_x: number | null;
  foco_y: number | null;
  descricao: string | null;
  atualizado_em: string | null;
  atualizado_por: string | null;
  anteriores: FotoAnterior[];
}

export interface Ajuste {
  foco_x?: number;
  foco_y?: number;
  descricao?: string;
}

const erro = (e: unknown, padrao: string) => new Error(getErrorMessage(e, padrao));

const fotoSiteService = {
  async listar(): Promise<LugarAdmin[]> {
    try {
      return (await api.get<LugarAdmin[]>("/fotos-site/admin")).data;
    } catch (e) {
      throw erro(e, "Não foi possível carregar as fotos do site.");
    }
  },

  async trocar(chave: ChaveFoto, arquivo: File, ajuste: Ajuste, aoEnviar?: (pct: number) => void): Promise<LugarAdmin[]> {
    const dados = new FormData();
    dados.append("foto", arquivo);
    if (ajuste.foco_x !== undefined) dados.append("foco_x", String(Math.round(ajuste.foco_x)));
    if (ajuste.foco_y !== undefined) dados.append("foco_y", String(Math.round(ajuste.foco_y)));
    if (ajuste.descricao !== undefined) dados.append("descricao", ajuste.descricao);
    try {
      return (
        await api.post<LugarAdmin[]>(`/fotos-site/${chave}`, dados, {
          timeout: 120000,
          onUploadProgress: (p) => p.total && aoEnviar?.(Math.round((p.loaded / p.total) * 100)),
        })
      ).data;
    } catch (e) {
      throw erro(e, "Não foi possível enviar a foto. Tente de novo.");
    }
  },

  async ajustar(chave: ChaveFoto, ajuste: Ajuste): Promise<LugarAdmin[]> {
    try {
      return (await api.patch<LugarAdmin[]>(`/fotos-site/${chave}`, ajuste)).data;
    } catch (e) {
      throw erro(e, "Não foi possível salvar o ajuste.");
    }
  },

  async usarAnterior(chave: ChaveFoto, id: number): Promise<LugarAdmin[]> {
    try {
      return (await api.post<LugarAdmin[]>(`/fotos-site/${chave}/anteriores/${id}`)).data;
    } catch (e) {
      throw erro(e, "Não foi possível voltar a essa foto.");
    }
  },

  async voltarOriginal(chave: ChaveFoto): Promise<LugarAdmin[]> {
    try {
      return (await api.delete<LugarAdmin[]>(`/fotos-site/${chave}`)).data;
    } catch (e) {
      throw erro(e, "Não foi possível voltar à foto original.");
    }
  },
};

export default fotoSiteService;
