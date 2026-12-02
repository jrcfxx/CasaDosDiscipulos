import React, { useState } from "react";
import Icone from "../ui/Icone";

interface CampoModulo {
  label?: string | null;
  tipo_campo?: string | null;
  conteudo?: unknown;
}

interface Props {
  modulo: { titulo: string; descricao?: string | null; campos?: CampoModulo[] | null };
  className?: string;
}

/**
 * "Baixar PDF" do conteúdo do módulo (todas as aulas, com capa e sumário), em papel claro.
 * O gerador e as fontes só são baixados no clique.
 */
const BotaoPdfModulo: React.FC<Props> = ({ modulo, className = "sc-btn sc-btn--contorno" }) => {
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const partes = (modulo.campos || [])
    .filter((c) => !["quiz", "questao"].includes(String(c.tipo_campo || "").toLowerCase()))
    .map((c) => ({ titulo: c.label || "", tipo: String(c.tipo_campo || "texto"), conteudo: c.conteudo == null ? "" : String(c.conteudo) }))
    .filter((p) => p.conteudo.trim());

  if (!partes.length) return null;

  const baixar = async () => {
    if (gerando) return;
    setGerando(true);
    setErro(null);
    try {
      const { gerarPdfModulo } = await import("../../utils/pdfModulo");
      await gerarPdfModulo({ titulo: modulo.titulo, descricao: modulo.descricao || undefined, partes });
    } catch (e) {
      console.error(e);
      setErro("Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setGerando(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={baixar}
        disabled={gerando}
        aria-busy={gerando}
        title="Baixar todas as aulas deste módulo em PDF, para ler ou imprimir"
      >
        {gerando ? <span className="btn-spinner" aria-hidden /> : <Icone nome="arquivo" tamanho={15} />}
        {gerando ? "Gerando PDF…" : "Baixar PDF"}
      </button>
      {erro && (
        <span role="alert" style={{ color: "#f2a69c", fontSize: "0.82rem", fontWeight: 600 }}>
          {erro}
        </span>
      )}
    </>
  );
};

export default BotaoPdfModulo;
