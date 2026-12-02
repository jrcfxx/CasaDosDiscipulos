import axios, {
  AxiosInstance,
  InternalAxiosRequestConfig,
  AxiosError,
} from "axios";
import authService, { OPCOES_SESSAO } from "./authService";

const API_URL = import.meta.env.REACT_APP_API_URL || "http://localhost:3001/api";

/**
 * Instância configurada do Axios
 * Inclui interceptors para adicionar token automaticamente
 */
const api: AxiosInstance = axios.create({
  baseURL: API_URL,
  // Sessão no cookie HttpOnly + cabeçalho exigido pelo servidor contra CSRF
  withCredentials: OPCOES_SESSAO.withCredentials,
  headers: {
    "Content-Type": "application/json",
    ...OPCOES_SESSAO.headers,
  },
  timeout: 10000, // 10 segundos
});

/**
 * Interceptor de requisição
 * Adiciona o token JWT em todas as requisições
 */
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // FormData: remover Content-Type para o navegador definir multipart/form-data com boundary
    if (config.data instanceof FormData && config.headers) {
      delete config.headers["Content-Type"];
    }

    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  }
);

/** Evita múltiplos reloads quando várias requests retornam 401 ao mesmo tempo */
let isLoggingOut = false;

/**
 * Interceptor de resposta
 * Trata erros globalmente e faz logout em caso de token inválido/expirado
 */
api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ error?: string; codigo?: string }>) => {
    const status = error.response?.status;
    const caminhoAtual = window.location.pathname + window.location.search;

    // Senha provisória: o servidor só libera a criação da senha
    if (status === 403 && error.response?.data?.codigo === "TROCAR_SENHA") {
      try {
        const usuario = JSON.parse(localStorage.getItem("usuario") || "null");
        if (usuario) localStorage.setItem("usuario", JSON.stringify({ ...usuario, trocar_senha: true }));
      } catch {
        /* ignore */
      }
      if (!window.location.pathname.startsWith("/criar-senha")) {
        authService.definirRetorno(caminhoAtual);
        window.location.assign("/criar-senha");
      }
    }

    // Falta confirmar e-mail/WhatsApp: o servidor só libera a verificação (vale também para
    // quem já estava conectado antes desta regra existir)
    if (status === 403 && error.response?.data?.codigo === "VERIFICAR_CONTATOS") {
      try {
        const usuario = JSON.parse(localStorage.getItem("usuario") || "null");
        if (usuario) localStorage.setItem("usuario", JSON.stringify({ ...usuario, verificar_contatos: true }));
      } catch {
        /* ignore */
      }
      const p = window.location.pathname;
      if (!p.startsWith("/verificar-contatos") && !p.startsWith("/criar-senha") && !p.startsWith("/login")) {
        authService.definirRetorno(caminhoAtual);
        window.location.assign("/verificar-contatos");
      }
    }

    if (status === 401 && !isLoggingOut) {
      isLoggingOut = true;
      authService.limparDadosLocais();

      if (!window.location.pathname.startsWith("/login")) {
        // Explica o motivo na tela de login e volta para cá depois de entrar
        authService.definirAviso(error.response?.data?.error || "Sua sessão expirou. Entre novamente.");
        authService.definirRetorno(caminhoAtual);
        window.location.assign("/login");
      } else {
        isLoggingOut = false;
      }
    }

    return Promise.reject(error);
  }
);

export default api;
