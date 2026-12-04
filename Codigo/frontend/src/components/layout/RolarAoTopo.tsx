import { useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/**
 * Ao abrir outra página do site, começa do topo (o roteador não faz isso sozinho).
 * - Voltar/avançar do navegador (POP): mantém a posição, como o navegador costuma fazer.
 * - Links com âncora (#programacao, #campanha-nova-sede...): a própria página rola até a seção.
 */
const RolarAoTopo: React.FC = () => {
  const { pathname, hash } = useLocation();
  const tipo = useNavigationType();

  useLayoutEffect(() => {
    if (tipo === "POP" || hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname, hash, tipo]);

  return null;
};

export default RolarAoTopo;
