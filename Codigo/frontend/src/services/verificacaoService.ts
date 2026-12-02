import api from "./apiClient";
import { getErrorMessage } from "../utils/errorUtils";
import type { AxiosError } from "axios";

export type Canal = "email";

export interface StatusVerificacao {
  pendentes: Canal[];
  validade_min: number;
  email: {
    disponivel: boolean;
    endereco: string;
    verificado: boolean;
    verificado_em: string | null;
    codigo_enviado: boolean;
    reenviar_em_seg: number;
  };
}

export interface CanaisVerificacao {
  email: boolean;
}

/** Erro da API com a mensagem para a pessoa e o código do motivo (CODIGO_INCORRETO, AGUARDE...) */
export class ErroVerificacao extends Error {
  constructor(
    message: string,
    readonly codigo?: string
  ) {
    super(message);
  }
}

function erro(e: unknown, padrao: string): ErroVerificacao {
  const codigo = (e as AxiosError<{ codigo?: string }>)?.response?.data?.codigo;
  return new ErroVerificacao(getErrorMessage(e, padrao), codigo);
}

const verificacaoService = {
  async status(): Promise<StatusVerificacao> {
    try {
      return (await api.get<StatusVerificacao>("/verificacao")).data;
    } catch (e) {
      throw erro(e, "Não foi possível carregar seus contatos.");
    }
  },

  async enviar(canal: Canal = "email"): Promise<{ reenviar_em_seg?: number; ja_verificado?: boolean }> {
    try {
      // Enviar espera o servidor de e-mail aceitar: pode levar mais que os 10 s padrão
      return (await api.post(`/verificacao/${canal}/enviar`, undefined, { timeout: 30000 })).data;
    } catch (e) {
      throw erro(e, "Não foi possível enviar o código.");
    }
  },

  async confirmar(canal: Canal, codigo: string): Promise<StatusVerificacao> {
    try {
      return (await api.post<StatusVerificacao>(`/verificacao/${canal}/confirmar`, { codigo })).data;
    } catch (e) {
      throw erro(e, "Não foi possível conferir o código.");
    }
  },

  async trocarEmail(email: string, senha: string): Promise<StatusVerificacao> {
    try {
      return (await api.put<StatusVerificacao>("/verificacao/email", { email, senha })).data;
    } catch (e) {
      throw erro(e, "Não foi possível trocar o e-mail.");
    }
  },

  /** Secretaria: o envio de e-mail está funcionando? */
  async canais(): Promise<CanaisVerificacao> {
    return (await api.get<CanaisVerificacao>("/verificacao/canais")).data;
  },
};

export default verificacaoService;
