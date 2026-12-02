import React, { useState } from "react";
import Icone from "../ui/Icone";
import { formatarConteudoCampo } from "../../utils/moduloConteudoUtils";
import { minutosDeLeitura } from "../../utils/textoFormatado";
import "../../style/previaModulo.css";

/** Um item da lista. Sem `corpo`, a linha é só informativa (não abre). */
export interface ItemPrevia {
  titulo: string;
  /** Tipo do conteúdo ("Texto longo", "Vídeo", "Pergunta"...) */
  tipo: string;
  /** Texto curto depois do tipo ("4 min de leitura", "obrigatório"...) */
  resumo?: string;
  /** Marca de destaque (ex.: pergunta de quiz) */
  destaque?: boolean;
  /** O que aparece ao abrir. Só é desenhado quando a linha está aberta (vídeos não carregam antes). */
  corpo?: () => React.ReactNode;
}

/**
 * Lista compacta "como a pessoa vê": uma linha por item, que abre e fecha.
 * Fechados não desenham nada (um vídeo ou um texto de apostila inteiro empurrava a página para baixo
 * e carregava tudo de uma vez). Usada em módulos, lições, quizzes e formulários.
 */
export const ListaPrevia: React.FC<{ itens: ItemPrevia[] }> = ({ itens }) => {
  const [abertos, setAbertos] = useState<Set<number>>(() => new Set());
  const abriveis = itens.map((it, i) => (it.corpo ? i : -1)).filter((i) => i >= 0);
  const todosAbertos = abriveis.length > 0 && abriveis.every((i) => abertos.has(i));

  const alternar = (i: number) =>
    setAbertos((prev) => {
      const n = new Set(prev);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  return (
    <div className="pm">
      {abriveis.length > 1 && (
        <div className="pm-barra">
          <span>
            {itens.length} {itens.length === 1 ? "item" : "itens"}
          </span>
          <button type="button" className="pm-barra__botao" onClick={() => setAbertos(todosAbertos ? new Set() : new Set(abriveis))}>
            {todosAbertos ? "Recolher tudo" : "Abrir tudo"}
          </button>
        </div>
      )}
      <ol className="pm-lista">
        {itens.map((it, i) => {
          const aberto = abertos.has(i);
          const idCorpo = `pm-corpo-${i}`;
          const conteudoLinha = (
            <>
              <span className="pm-item__numero" aria-hidden>
                {i + 1}
              </span>
              <span className="pm-item__texto">
                <span className="pm-item__nome">{it.titulo || "Sem título"}</span>
                <span className="pm-item__meta">
                  <span className={`pm-item__tipo${it.destaque ? " pm-item__tipo--destaque" : ""}`}>{it.tipo}</span>
                  {it.resumo && <span className="pm-item__resumo"> · {it.resumo}</span>}
                </span>
              </span>
              {it.corpo && <Icone nome="abrir" tamanho={16} className="pm-item__seta" />}
            </>
          );
          return (
            <li key={i} className={`pm-item${aberto ? " pm-item--aberto" : ""}${it.destaque ? " pm-item--destaque" : ""}`}>
              <h4 className="pm-item__titulo">
                {it.corpo ? (
                  <button type="button" className="pm-item__botao" aria-expanded={aberto} aria-controls={idCorpo} onClick={() => alternar(i)}>
                    {conteudoLinha}
                  </button>
                ) : (
                  <div className="pm-item__botao pm-item__botao--fixo">{conteudoLinha}</div>
                )}
              </h4>
              {aberto && it.corpo && (
                <div id={idCorpo} className="pm-item__corpo campo-conteudo">
                  {it.corpo()}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export interface CampoPrevia {
  tipo_campo?: string;
  label?: string;
  conteudo?: unknown;
}

/** Resumo de uma linha do que tem dentro do conteúdo, para decidir se vale abrir */
function resumo(campo: CampoPrevia): string {
  const c = campo.conteudo;
  if (c == null || c === "") return "sem conteúdo";
  if (typeof c === "string") {
    if (/(youtube\.com|youtu\.be|vimeo\.com|\.mp4|\.webm|\.ogg)/i.test(c)) return "vídeo";
    if (/^\/?uploads\//i.test(c) || /\.(pdf|png|jpe?g|gif|webp|docx?|pptx?|xlsx?)$/i.test(c)) return "arquivo";
    if (c.length > 280) return `${minutosDeLeitura(c)} min de leitura`;
    if (/^https?:\/\//i.test(c)) return "link";
    return c.replace(/\s+/g, " ").slice(0, 70) + (c.length > 70 ? "…" : "");
  }
  return "";
}

/** Versão para campos de módulo e lição (título, tipo e conteúdo formatado) */
const PreviaConteudo: React.FC<{
  campos: CampoPrevia[];
  /** Nome amigável do tipo ("Texto longo", "Vídeo"...) */
  nomeDoTipo: (tipo: string) => string;
  /** Como desenhar o conteúdo aberto (padrão: o formato dos módulos) */
  renderCorpo?: (campo: CampoPrevia) => React.ReactNode;
}> = ({ campos, nomeDoTipo, renderCorpo }) => (
  <ListaPrevia
    itens={campos.map((campo) => ({
      titulo: campo.label || "",
      tipo: nomeDoTipo(String(campo.tipo_campo)) || "Conteúdo",
      resumo: resumo(campo),
      corpo: () => (renderCorpo ? renderCorpo(campo) : formatarConteudoCampo(campo.conteudo)),
    }))}
  />
);

export default PreviaConteudo;
