import { useFotoSite } from "../../hooks/useFotoSite";
import React from "react";

/** Painel decorativo com foto ao lado dos formulários de entrada (Login e Criar senha). */
const PainelEntrada: React.FC = () => {
  const foto = useFotoSite("entrada");
  return (
  <aside className="entrada-foto" aria-hidden>
    <div className="entrada-foto__imagem" style={foto.estilo} />
    <p className="entrada-foto__cantos">
      <span>Portal do Discípulo</span>
      <span>Casa dos Discípulos</span>
    </p>
    <p className="entrada-foto__frase">
      Aqui é a <em>nossa Casa.</em>
    </p>
  </aside>
  );
};

export default PainelEntrada;
