import React, { useEffect } from "react";
import { Navigate } from "react-router-dom";
import authService from "../services/authService";

/**
 * Destino depois do login, decidido num lugar só:
 * senha provisória → "Crie sua senha"; senão a página onde a pessoa estava; senão o portal.
 */
const RedirecionarAposLogin: React.FC<{ precisaTrocarSenha: boolean; precisaVerificar?: boolean; portal: string }> = ({
  precisaTrocarSenha,
  precisaVerificar = false,
  portal,
}) => {
  const pendente = precisaTrocarSenha || precisaVerificar;
  const destino = precisaTrocarSenha ? "/criar-senha" : precisaVerificar ? "/verificar-contatos" : authService.obterRetorno() ?? portal;
  // "Crie sua senha" e "Confirme seus contatos" ainda usam o destino guardado; nos outros casos ele já foi usado
  useEffect(() => {
    if (!pendente) authService.limparRetorno();
  }, [pendente]);
  return <Navigate to={destino} replace />;
};

export default RedirecionarAposLogin;
