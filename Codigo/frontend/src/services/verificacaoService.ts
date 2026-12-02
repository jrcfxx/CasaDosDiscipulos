import api from "./apiClient";
import { getErrorMessage } from "../utils/errorUtils";
import type { AxiosError } from "axios";

export type Canal = "email" | "whatsapp";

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
  whatsapp: {
    disponivel: boolean;
    telefone: string | null;
    verificado: boolean;
    verificado_em: string | null;
    dispensado: boolean;
    codigo_enviado: boolean;
    reenviar_em_seg: number;
  };
}

export interface CanaisVerificacao {
  email: boolean;
  whatsapp: boolean;
  whatsapp_detalhe: { configurado: boolean; conectado: boolean; estado: string; checado_em: string | null };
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

  async enviar(canal: Canal): Promise<{ reenviar_em_seg?: number; ja_verificado?: boolean }> {
    try {
      // Enviar espera o servidor de e-mail/WhatsApp aceitar: pode levar mais que os 10 s padrão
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

  async trocarTelefone(telefone: string): Promise<StatusVerificacao> {
    try {
      return (await api.put<StatusVerificacao>("/verificacao/telefone", { telefone })).data;
    } catch (e) {
      throw erro(e, "Não foi possível trocar o número.");
    }
  },

  async dispensarWhatsApp(): Promise<StatusVerificacao> {
    try {
      return (await api.post<StatusVerificacao>("/verificacao/whatsapp/dispensar")).data;
    } catch (e) {
      throw erro(e, "Não foi possível salvar.");
    }
  },

  /** Secretaria: e-mail e WhatsApp da Casa estão funcionando? */
  async canais(atualizar = false): Promise<CanaisVerificacao> {
    return (await api.get<CanaisVerificacao>("/verificacao/canais", { params: atualizar ? { atualizar: 1 } : undefined })).data;
  },

  /** Secretaria: volta a pedir o WhatsApp de quem tinha dispensado */
  async retirarDispensa(idUsuario: number): Promise<void> {
    try {
      await api.post(`/verificacao/usuarios/${idUsuario}/retirar-dispensa`);
    } catch (e) {
      throw erro(e, "Não foi possível salvar.");
    }
  },
};

export default verificacaoService;
