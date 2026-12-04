import apiClient from "./apiClient";

export interface Ministerio {
  id_ministerio: number;
  nome: string;
  descricao?: string | null;
  ativo: boolean;
  ordem: number;
  lideres?: { id_usuario: number; nome: string }[];
  /** Ministérios com os quais a mesma pessoa pode ser escalada no mesmo evento */
  id_paralelismos?: number[];
}

/** Função do ministério na escala (Louvor: Vocal, Bateria…; Mídia: Story, Fotos…) */
export interface FuncaoMinisterio {
  id_ministerio_funcao?: number;
  /** Identificador fixo gravado na escala (não muda ao renomear) */
  chave?: string;
  nome: string;
  /** Pessoas por evento; null = sem limite */
  vagas: number | null;
  ordem?: number;
  ativo?: boolean;
}

export type TipoCampo = "texto" | "texto_longo" | "lista";

/** Informação extra preenchida ao escalar (Louvor: Músicas, Tom…) */
export interface CampoMinisterio {
  id_ministerio_campo?: number;
  chave?: string;
  rotulo: string;
  tipo: TipoCampo;
  opcoes: string[];
}

export interface EstruturaMinisterio {
  id_ministerio: number;
  nome: string;
  /** Todas, inclusive arquivadas (ativo=false), para dar nome a escalas antigas */
  funcoes: FuncaoMinisterio[];
  campos: CampoMinisterio[];
}

export interface PessoaResumo {
  id_usuario: number;
  nome: string;
  /** Só em getPessoas: "membro" | "lider" | "administrador" */
  tipo?: string;
}

/** Ministério completo para a tela "Ministérios" */
export interface MinisterioGestao extends Ministerio {
  lideres: PessoaResumo[];
  equipe: PessoaResumo[];
  funcoes: FuncaoMinisterio[];
  campos: CampoMinisterio[];
  id_paralelismos: number[];
}

const ministerioService = {
  async getAll(incluirInativos = false): Promise<Ministerio[]> {
    const params = incluirInativos ? "?incluirInativos=true" : "";
    const res = await apiClient.get(`/ministerios${params}`);
    return res.data;
  },

  async getById(id: number): Promise<Ministerio> {
    const res = await apiClient.get(`/ministerios/${id}`);
    return res.data;
  },

  async create(data: {
    nome: string;
    descricao?: string;
    ativo?: boolean;
    ordem?: number;
    id_lideres?: number[];
    id_paralelismos?: number[];
  }): Promise<Ministerio> {
    const res = await apiClient.post("/ministerios", data);
    return res.data;
  },

  async update(
    id: number,
    data: Partial<{
      nome: string;
      descricao: string;
      ativo: boolean;
      ordem: number;
      id_lideres: number[];
      id_paralelismos: number[];
    }>
  ): Promise<Ministerio> {
    const res = await apiClient.put(`/ministerios/${id}`, data);
    return res.data;
  },

  async delete(id: number): Promise<void> {
    await apiClient.delete(`/ministerios/${id}`);
  },

  async getParticipantes(id: number): Promise<{ id_usuario: number; nome: string }[]> {
    const res = await apiClient.get(`/ministerios/${id}/participantes`);
    return res.data;
  },

  async setParticipantes(id: number, idUsuarios: number[]): Promise<void> {
    await apiClient.put(`/ministerios/${id}/participantes`, { id_usuarios: idUsuarios });
  },

  /** Funções e campos de todos os ministérios ativos (qualquer pessoa logada) */
  async getEstruturas(): Promise<EstruturaMinisterio[]> {
    return (await apiClient.get("/ministerios/estrutura")).data;
  },

  /** Ministérios que o usuário pode editar (admin: todos; líder: os que lidera) */
  async getGestao(): Promise<MinisterioGestao[]> {
    return (await apiClient.get("/ministerios/gestao")).data;
  },

  /** Pessoas ativas para montar a equipe */
  async getPessoas(): Promise<PessoaResumo[]> {
    return (await apiClient.get("/ministerios/pessoas")).data;
  },

  async salvarEstrutura(
    id: number,
    dados: { funcoes: FuncaoMinisterio[]; campos: CampoMinisterio[] }
  ): Promise<{ funcoes: FuncaoMinisterio[]; campos: CampoMinisterio[] }> {
    const payload = {
      funcoes: dados.funcoes.map((f) => ({ id_ministerio_funcao: f.id_ministerio_funcao ?? null, nome: f.nome.trim(), vagas: f.vagas ?? null })),
      campos: dados.campos.map((c) => ({
        id_ministerio_campo: c.id_ministerio_campo ?? null,
        rotulo: c.rotulo.trim(),
        tipo: c.tipo,
        opcoes: c.tipo === "lista" ? c.opcoes.map((o) => o.trim()).filter(Boolean) : [],
      })),
    };
    return (await apiClient.put(`/ministerios/${id}/estrutura`, payload)).data;
  },
};

export default ministerioService;
