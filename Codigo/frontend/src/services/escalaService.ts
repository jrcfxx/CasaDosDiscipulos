import apiClient from "./apiClient";

export interface EscalaEvento {
  id_escala_evento: number;
  titulo: string;
  data_hora: string;
  data_hora_fim?: string | null;
  descricao?: string | null;
  ativo: boolean;
  status?: "rascunho" | "publicada" | "concluida";
  id_criador?: number | null;
  data_criacao?: string;
  data_atualizacao?: string;
  areas?: EscalaArea[];
  ministerios?: { id_ministerio: number; nome: string }[];
}

/** Função do ministério como vale NESTE evento (vagas do evento; vagas_padrao = do ministério) */
export interface FuncaoNoEvento {
  id_ministerio_funcao: number;
  chave: string;
  nome: string;
  vagas: number | null;
  vagas_padrao?: number | null;
  /** Tem ajuste só deste evento */
  ajustada?: boolean;
  ativo?: boolean;
  /** Só em funcoes_todas: escondida neste evento */
  oculta_no_evento?: boolean;
}

export interface EscalaArea {
  id_escala_area: number;
  id_escala_evento: number;
  nome: string;
  ordem: number;
  id_ministerio?: number | null;
  atribuicoes?: EscalaAtribuicao[];
  podeGerenciar?: boolean;
  /** Funções que aparecem neste evento */
  funcoes?: FuncaoNoEvento[];
  /** Todas as funções do ministério (inclusive escondidas aqui e arquivadas) */
  funcoes_todas?: FuncaoNoEvento[];
}

export interface EscalaAtribuicao {
  id_escala_atribuicao: number;
  id_escala_area: number;
  id_usuario: number;
  usuario_nome?: string;
  area_nome?: string;
  detalhes?: Record<string, string | number | null>;
}

export interface EscalaEventoCompleto extends EscalaEvento {
  areas: (EscalaArea & { atribuicoes: EscalaAtribuicao[]; podeGerenciar?: boolean })[];
  ministerios?: { id_ministerio: number; nome: string }[];
}

export interface UsuarioParaEscalar {
  id_usuario: number;
  nome: string;
  /** Já tem alguma função neste evento (o líder decide se é exceção) */
  ja_escalado?: boolean;
  areas_no_evento?: string[];
}

export interface EscalaConflito {
  tipo: string;
  valido?: boolean;
  mensagem: string;
  sugestao?: string;
  skip?: boolean;
}

export interface MinhaEscala {
  id: number;
  evento: { id: number; nome: string; status: string };
  inicio: string;
  fim?: string | null;
  area: string;
  idArea: number;
  detalhes?: Record<string, string | number | null> | null;
  equipe: {
    nome: string;
    pessoas: { id: number; nome: string; detalhes?: Record<string, string | number | null> | null }[];
  }[];
}

export interface SlotMembro {
  id: number;
  membroEscalaId: number;
  ordem: number;
  id_escala_area: number;
  tipoSlot?: string | null;
  detalhes?: Record<string, string | number | null> | null;
  usuario: { id: number; nome: string; telefone?: string | null };
}

export interface EscalaHistoricoItem {
  id_escala_historico: number;
  id_escala_evento: number;
  id_usuario: number | null;
  usuario_nome?: string | null;
  acao: string;
  dados_antes?: unknown;
  dados_depois?: unknown;
  criado_em: string;
}

export interface SlotInstrumento {
  tipo: string;
  nome: string;
  id_ministerio_funcao?: number | null;
  limite: number | null;
  atual: number;
  ordem: number;
  chaveDetalhe: string | null;
  id_escala_area: number;
  areaNome: string;
  id_ministerio?: number | null;
  podeGerenciar: boolean;
  /** false = rascunho: só a liderança vê e ninguém foi avisado */
  publicada?: boolean;
  membros: SlotMembro[];
}

export interface ResumoPublicacao {
  totalEventos: number;
  totalAreas: number;
  totalPessoas: number;
  eventosSemNinguem: number;
  areasVazias: number;
  eventos: {
    id: number;
    titulo: string;
    data_hora: string;
    totalPessoas: number;
    areasVazias: string[];
    areas: { id: number; nome: string; pessoas: number }[];
  }[];
}

export interface AvisosPendentes {
  totalPessoas: number;
  totalMudancas: number;
  pessoas: {
    id_usuario: number;
    nome: string;
    itens: {
      id_evento: number;
      titulo: string;
      data_hora: string;
      tipo: "nova" | "alterada" | "removida";
      funcoes: { area: string }[];
    }[];
  }[];
}

export interface PublicarEscalaParams {
  inicio?: string;
  fim?: string;
  ids_eventos?: number[];
  ids_ministerios?: number[];
}

export interface EventoUnificado {
  id: number;
  escalaId: number;
  nome: string;
  tipo: string;
  data: string;
  horaInicio: string;
  horaFim: string;
  data_hora: string;
  data_hora_fim?: string | null;
  status: string;
  descricao?: string | null;
  instrumentos: Record<string, SlotInstrumento>;
  totais: {
    instrumentos: number;
    vagasTotal: number;
    vagasPreenchidas: number;
    vagasDisponiveis: number;
    totalPessoas: number;
  };
}

export interface EstatisticasPessoaRanking {
  id: number;
  nome: string;
  totalEscalas: number;
  diasEscalado?: number;
  funcoesPrincipais?: { nome: string; quantidade: number }[];
}

export interface EstatisticasEscala {
  totalEventos: number;
  totalPessoas: number;
  pessoasUnicas: number;
  pessoaMaisEscalada?: EstatisticasPessoaRanking | null;
  pessoasMaisEscaladas?: EstatisticasPessoaRanking[];
  pessoasMenosEscaladas?: EstatisticasPessoaRanking[];
  instrumentosMaisUsados?: { instrumento?: string; tipo?: string; quantidade: number }[];
  areasMaisUsadas?: { area: string; quantidade: number }[];
  porTipo?: { chave: string; quantidade: number }[];
  porStatus?: { chave: string; quantidade: number }[];
  porDiaSemana?: { chave: string; quantidade: number }[];
  vagasTotal?: number;
  vagasPreenchidas?: number;
  vagasDisponiveis?: number;
  taxaPreenchimento?: number;
  mediaPessoasPorEvento?: number;
  eventosPassados?: number;
  eventosHoje?: number;
  eventosFuturos?: number;
  eventosSemPessoas?: {
    id: number;
    nome: string;
    data: string;
    horaInicio?: string;
    status?: string;
  }[];
  eventosIncompletos?: {
    id: number;
    nome: string;
    data: string;
    horaInicio?: string;
    status?: string;
    vagasDisponiveis?: number;
    slotsVazios?: { tipo: string; nome: string; area: string; atual: number; limite: number | null }[];
  }[];
  totalEventosSemPessoas?: number;
  totalEventosIncompletos?: number;
  alertas?: string[];
  diasComEventos?: number;
  diasVazios?: number;
}

export interface VisualizacaoMes {
  ano: number;
  mes: number;
  mesNome: string;
  totalDias: number;
  dias: {
    data: string;
    diaDaSemana: string;
    diaNumero: number;
    temEventos: boolean;
    totalEventos: number;
    totalPessoas: number;
    eventos: EventoUnificado[];
  }[];
  estatisticas: EstatisticasEscala;
}

export interface VisualizacaoPeriodo {
  inicio: string;
  fim: string;
  eventos: EventoUnificado[];
  estatisticas: EstatisticasEscala;
}

export interface MoverMembroPayload {
  membroEscalaOrigemId: number;
  escalaDestinoId: number;
  instrumentoDestino: string;
  id_escala_area?: number;
  forcarMovimento?: boolean;
}

export interface ValidacaoMover {
  sucesso: boolean;
  valido: boolean;
  podeProsseguir: boolean;
  /** true = conflitos podem ser aceitos pelo líder ("continuar mesmo assim") */
  confirmavel?: boolean;
  conflitos: EscalaConflito[];
  avisos: EscalaConflito[];
}

export interface EscalasPessoa {
  usuario: { id: number; nome: string; email?: string };
  periodo: { dataInicio: string; dataFim: string };
  escalas: {
    id: number;
    data: string;
    diaDaSemana: string;
    evento: { id: number; nome: string; tipo: string };
    horario: string;
    instrumento: string;
    area: string;
    status: string;
  }[];
  estatisticas: {
    totalEscalas: number;
    instrumentos: { tipo: string; quantidade: number; percentual: number }[];
    diasEscalado: number;
  };
}

const escalaService = {
  async getEventos(params?: {
    ano?: number;
    mes?: number;
    ativo?: boolean;
    status?: string;
  }): Promise<EscalaEvento[]> {
    const searchParams = new URLSearchParams();
    if (params?.ano) searchParams.set("ano", String(params.ano));
    if (params?.mes) searchParams.set("mes", String(params.mes));
    if (params?.ativo !== undefined) searchParams.set("ativo", params.ativo ? "1" : "0");
    if (params?.status) searchParams.set("status", params.status);
    const qs = searchParams.toString();
    const response = await apiClient.get(qs ? `/escala/eventos?${qs}` : "/escala/eventos");
    return response.data;
  },

  async getVisaoDia(data: string): Promise<EscalaEventoCompleto[]> {
    const response = await apiClient.get(`/escala/visao/dia/${data}`);
    return response.data;
  },

  async getVisaoSemana(dataInicio: string): Promise<EscalaEventoCompleto[]> {
    const response = await apiClient.get(`/escala/visao/semana/${dataInicio}`);
    return response.data;
  },

  async getVisaoMes(ano: number, mes: number): Promise<EscalaEventoCompleto[]> {
    const response = await apiClient.get(`/escala/visao/mes/${ano}/${mes}`);
    return response.data;
  },

  /** Próximas datas em que a pessoa logada serve, com a equipe de cada evento */
  async getMinhasEscalas(dias = 120): Promise<MinhaEscala[]> {
    const response = await apiClient.get(`/escala/minhas?dias=${dias}`);
    return response.data;
  },

  async getEventoCompleto(id: number): Promise<EscalaEventoCompleto> {
    const response = await apiClient.get(`/escala/eventos/${id}/completo`);
    return response.data;
  },

  async getUsuariosParaEscalar(
    idEvento: number,
    nomeArea?: string
  ): Promise<UsuarioParaEscalar[]> {
    const params = nomeArea ? `?area=${encodeURIComponent(nomeArea)}` : "";
    const response = await apiClient.get(
      `/escala/eventos/${idEvento}/usuarios-para-escalar${params}`
    );
    return response.data;
  },

  async createEvento(data: {
    titulo: string;
    data_hora: string;
    data_hora_fim?: string | null;
    descricao?: string;
    ativo?: boolean;
    status?: string;
    areas?: string[];
    id_ministerios?: number[];
  }): Promise<EscalaEvento> {
    const response = await apiClient.post("/escala/eventos", data);
    return response.data;
  },

  async updateEvento(
    id: number,
    data: Partial<{
      titulo: string;
      data_hora: string;
      data_hora_fim?: string | null;
      descricao: string;
      ativo: boolean;
      status: string;
      areas: string[];
      id_ministerios: number[];
    }>
  ): Promise<EscalaEvento> {
    const response = await apiClient.put(`/escala/eventos/${id}`, data);
    return response.data;
  },

  async deleteEvento(id: number): Promise<void> {
    await apiClient.delete(`/escala/eventos/${id}`);
  },

  async addAtribuicao(
    id_escala_area: number,
    id_usuario: number,
    detalhes?: Record<string, string | number | null>,
    confirmarConflitos = false
  ): Promise<EscalaAtribuicao> {
    const response = await apiClient.post("/escala/atribuicoes", {
      id_escala_area,
      id_usuario,
      detalhes: detalhes || {},
      confirmarConflitos: confirmarConflitos || undefined,
    });
    return response.data;
  },

  async updateAtribuicao(
    id: number,
    detalhes: Record<string, string | number | null>,
    confirmarConflitos = false
  ): Promise<EscalaAtribuicao> {
    const response = await apiClient.put(`/escala/atribuicoes/${id}`, {
      detalhes,
      confirmarConflitos: confirmarConflitos || undefined,
    });
    return response.data;
  },

  async removeAtribuicao(id: number): Promise<void> {
    await apiClient.delete(`/escala/atribuicoes/${id}`);
  },

  async validarAtribuicao(
    idEvento: number,
    data: {
      id_escala_area: number;
      id_usuario: number;
      detalhes?: Record<string, string | number | null>;
    }
  ): Promise<{ sucesso: boolean; conflitos: EscalaConflito[]; confirmavel?: boolean }> {
    const response = await apiClient.post(`/escala/eventos/${idEvento}/validar`, data);
    return response.data;
  },

  async moverAtribuicao(
    idAtribuicao: number,
    id_escala_area: number,
    detalhes?: Record<string, string | number | null>,
    forcarMovimento = false
  ): Promise<EscalaAtribuicao> {
    const response = await apiClient.post(`/escala/atribuicoes/${idAtribuicao}/mover`, {
      id_escala_area,
      detalhes,
      forcarMovimento: forcarMovimento || undefined,
    });
    return response.data;
  },

  /** Conferência antes de publicar: o que vai ao ar e quantas pessoas serão avisadas */
  async resumoPublicacao(params: PublicarEscalaParams): Promise<ResumoPublicacao> {
    const response = await apiClient.post("/escala/publicar/resumo", params);
    return response.data;
  },

  async publicarEscala(params: PublicarEscalaParams): Promise<{ eventos: number; areas: number; pessoas: number }> {
    const response = await apiClient.post("/escala/publicar", params);
    return response.data;
  },

  /** Mudanças em escala já publicada que ainda não foram avisadas */
  async getAvisosPendentes(): Promise<AvisosPendentes> {
    const response = await apiClient.get("/escala/avisos-pendentes");
    return response.data;
  },

  async enviarAvisosPendentes(): Promise<{ pessoas: number; mudancas: number }> {
    const response = await apiClient.post("/escala/avisos-pendentes/enviar");
    return response.data;
  },

  async publicarEvento(id: number): Promise<EscalaEvento> {
    const response = await apiClient.post(`/escala/eventos/${id}/publicar`);
    return response.data;
  },

  async getHistorico(id: number): Promise<EscalaHistoricoItem[]> {
    const response = await apiClient.get(`/escala/eventos/${id}/historico`);
    return response.data;
  },

  async desfazer(idEvento: number): Promise<EscalaEventoCompleto> {
    const response = await apiClient.post(`/escala/eventos/${idEvento}/desfazer`);
    return response.data;
  },

  /** Intervalo livre (até 6 meses): eventos completos + estatísticas. Planilha e relatório. */
  async getVisualizacaoPeriodo(
    inicio: string,
    fim: string,
    ministerios?: number[]
  ): Promise<VisualizacaoPeriodo> {
    const filtro = ministerios?.length ? `&ministerios=${ministerios.join(",")}` : "";
    const response = await apiClient.get(`/escala/visualizacao/periodo?inicio=${inicio}&fim=${fim}${filtro}`);
    return response.data.dados ?? response.data;
  },

  async getVisualizacaoMes(
    ano: number,
    mes: number,
    modo = "compacto",
    ministerios?: number[]
  ): Promise<VisualizacaoMes> {
    const filtro = ministerios?.length ? `&ministerios=${ministerios.join(",")}` : "";
    const response = await apiClient.get(`/escala/visualizacao/mes/${ano}/${mes}?modo=${modo}${filtro}`);
    return response.data.dados ?? response.data;
  },

  /** Funções do ministério só neste evento: esconder as que não vão ter ou mudar as vagas */
  async ajustarFuncoesArea(
    idArea: number,
    ajustes: { id_ministerio_funcao: number; vagas: number | null; oculta: boolean }[]
  ): Promise<{ funcoes: FuncaoNoEvento[]; funcoes_todas: FuncaoNoEvento[] }> {
    return (await apiClient.put(`/escala/areas/${idArea}/funcoes`, { ajustes })).data;
  },

  async validarMoverMembro(data: MoverMembroPayload): Promise<ValidacaoMover> {
    const response = await apiClient.post("/escala/mover-membro-validar", data);
    return response.data;
  },

  async moverMembro(data: MoverMembroPayload): Promise<{ sucesso: boolean; mensagem: string }> {
    const response = await apiClient.put("/escala/mover-membro", data);
    return response.data;
  },

  async getEscalasDaPessoa(
    usuarioId: number,
    dataInicio: string,
    dataFim: string
  ): Promise<EscalasPessoa> {
    const response = await apiClient.get(
      `/escala/pessoa/${usuarioId}/periodo?dataInicio=${dataInicio}&dataFim=${dataFim}`
    );
    return response.data.dados ?? response.data;
  },

};

export default escalaService;
