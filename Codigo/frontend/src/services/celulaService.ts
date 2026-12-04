import apiClient from "./apiClient";
import { ASSETS_BASE } from "../config/api";

export interface LiderCelula {
  id_usuario: number;
  nome: string;
  email?: string;
  principal?: boolean;
}

export interface Celula {
  id_celula: number;
  nome: string;
  endereco?: string;
  dia_reuniao?: string;
  horario_reuniao?: string;
  categoria?: string | null;
  modalidade?: string | null;
  imagem_url?: string | null;
  gd_mae?: string | null;
  id_lider: number | null;
  id_lideres: number[];
  lideres?: LiderCelula[];
  ativa: boolean;
  nome_lider?: string;
  email_lider?: string;
}

export interface CelulaCreateUpdate {
  nome: string;
  endereco?: string | null;
  id_lideres: number[];
  dia_reuniao?: string | null;
  horario_reuniao?: string | null;
  categoria?: string | null;
  modalidade?: string | null;
  imagem_url?: string | null;
  gd_mae?: string | null;
  ativa?: boolean;
}

export function getCelulaImageUrl(imagemUrl?: string | null): string | null {
  if (!imagemUrl) return null;
  if (imagemUrl.startsWith("http")) return imagemUrl;
  return `${ASSETS_BASE}${imagemUrl.startsWith("/") ? "" : "/"}${imagemUrl}`;
}

const celulaService = {
  async getAll(): Promise<Celula[]> {
    const response = await apiClient.get("/celula");
    return response.data ?? [];
  },

  async getById(id: number): Promise<Celula> {
    const response = await apiClient.get(`/celula/${id}`);
    return response.data;
  },

  /** Listagem pública (sem token) */
  async getPublicas(): Promise<Celula[]> {
    const response = await apiClient.get("/celula/publicas");
    return response.data ?? [];
  },

  async getAtivas(): Promise<Celula[]> {
    const response = await apiClient.get("/celula/ativas");
    return response.data ?? [];
  },

  async getByLider(idLider: number): Promise<Celula[]> {
    const response = await apiClient.get(`/celula/lider/${idLider}`);
    return response.data ?? [];
  },

  async create(data: CelulaCreateUpdate): Promise<Celula> {
    const response = await apiClient.post("/celula", data);
    return response.data;
  },

  async update(id: number, data: CelulaCreateUpdate): Promise<Celula> {
    const response = await apiClient.put(`/celula/${id}`, data);
    return response.data;
  },

  async delete(id: number): Promise<void> {
    await apiClient.delete(`/celula/${id}`);
  },

  /** Envia a foto da célula (o servidor confere, tira os metadados e reduz). */
  async trocarFoto(id: number, arquivo: File, aoEnviar?: (pct: number) => void): Promise<{ imagem_url: string }> {
    const dados = new FormData();
    dados.append("foto", arquivo);
    const response = await apiClient.post(`/celula/${id}/foto`, dados, {
      timeout: 120000,
      onUploadProgress: (p) => p.total && aoEnviar?.(Math.round((p.loaded / p.total) * 100)),
    });
    return response.data;
  },

  /** Tira a foto: a página Células volta a mostrar a foto padrão. */
  async removerFoto(id: number): Promise<{ imagem_url: null }> {
    const response = await apiClient.delete(`/celula/${id}/foto`);
    return response.data;
  },
};

export default celulaService;
