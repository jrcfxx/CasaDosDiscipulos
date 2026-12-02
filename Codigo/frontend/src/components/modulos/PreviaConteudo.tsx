import React, { useState } from "react";
import Icone from "../ui/Icone";
import { formatarConteudoCampo } from "../../utils/moduloConteudoUtils";
import { minutosDeLeitura } from "../../utils/textoFormatado";
import "../../style/previaModulo.css";

export interface CampoPrevia {
  tipo_campo?: string;
  label?: string;
  conteudo?: unknown;
}

interface Props {
  campos: CampoPrevia[];
  /** Nome amigável do tipo ("Texto longo", "Vídeo"...) */
  nomeDoTipo: (tipo: string) => string;
}

/** Resumo de uma linha do que tem dentro do conteúdo, para decidir se vale abrir */
function resumo(campo: CampoPrevia): string {
  const tipo = String(campo.tipo_campo || "");
  const c = campo.conteudo;
  if (c == null || c === "") return "sem conteúdo";
  if (typeof c === "string") {
    if (/(youtube\.com|youtu\.be|vimeo\.com|\.mp4|\.webm|\.ogg)/i.test(c)) return "vídeo";
    if (/^\/?uploads\//i.test(c) || /\.(pdf|png|jpe?g|gif|webp|docx?|pptx?|xlsx?)$/i.test(c)) return "arquivo";
    if (c.length > 280) return `${minutosDeLeitura(c)} min de leitura`;
    if (/^https?:\/\//i.test(c)) return "link";
    return c.replace(/\s+/g, " ").slice(0, 70) + (c.length > 70 ? "…" : "");
  }
  return tipo === "video" ? "vídeo" : "";
}

/**
 * "Como o discípulo vê": cada conteúdo é uma linha que abre e fecha. Fechados não desenham nada
 * (um vídeo ou um texto de apostila inteiro empurrava a página para baixo e carregava tudo de uma vez).
 */
const PreviaConteudo: React.FC<Props> = ({ campos, nomeDoTipo }) => {
  const [abertos, setAbertos] = useState<Set<number>>(() => new Set());
  const todosAbertos = campos.length > 0 && abertos.size === campos.length;

  const alternar = (i: number) =>
    setAbertos((prev) => {
      const n = new Set(prev);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  return (
    <div className="pm">
      {campos.length > 1 && (
        <div className="pm-barra">
          <span>
            {campos.length} {campos.length === 1 ? "conteúdo" : "conteúdos"}
          </span>
          <button
            type="button"
            className="pm-barra__botao"
            onClick={() => setAbertos(todosAbertos ? new Set() : new Set(campos.map((_, i) => i)))}
          >
            {todosAbertos ? "Recolher tudo" : "Abrir tudo"}
          </button>
        </div>
      )}
      <ol className="pm-lista">
        {campos.map((campo, i) => {
          const aberto = abertos.has(i);
          const idCorpo = `pm-corpo-${i}`;
          const texto = resumo(campo);
          return (
            <li key={i} className={`pm-item${aberto ? " pm-item--aberto" : ""}`}>
              <h4 className="pm-item__titulo">
                <button type="button" className="pm-item__botao" aria-expanded={aberto} aria-controls={idCorpo} onClick={() => alternar(i)}>
                  <span className="pm-item__numero" aria-hidden>
                    {i + 1}
                  </span>
                  <span className="pm-item__texto">
                    <span className="pm-item__nome">{campo.label || "Sem título"}</span>
                    <span className="pm-item__meta">
                      <span className="pm-item__tipo">{nomeDoTipo(String(campo.tipo_campo)) || "Conteúdo"}</span>
                      {texto && <span className="pm-item__resumo"> · {texto}</span>}
                    </span>
                  </span>
                  <Icone nome="abrir" tamanho={16} className="pm-item__seta" />
                </button>
              </h4>
              {aberto && (
                <div id={idCorpo} className="pm-item__corpo campo-conteudo">
                  {formatarConteudoCampo(campo.conteudo)}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default PreviaConteudo;
