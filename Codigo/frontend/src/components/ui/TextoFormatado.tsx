import React, { useMemo } from "react";
import { lerTextoFormatado, type Bloco, type Inline, type ItemLista } from "../../utils/textoFormatado";
import Icone from "./Icone";
import "../../style/textoFormatado.css";

/** Desenha o texto em linha (negrito, itálico, lacuna, link) */
function Linha({ partes }: { partes: Inline[] }) {
  return (
    <>
      {partes.map((p, i) => {
        switch (p.t) {
          case "texto":
            return <React.Fragment key={i}>{p.v}</React.Fragment>;
          case "negrito":
            return (
              <strong key={i}>
                <Linha partes={p.filhos} />
              </strong>
            );
          case "italico":
            return (
              <em key={i}>
                <Linha partes={p.filhos} />
              </em>
            );
          case "lacuna":
            return (
              <span key={i} className="tf-lacuna" role="img" aria-label="espaço para completar" />
            );
          case "link":
            return (
              <a key={i} href={p.url} target="_blank" rel="noopener noreferrer">
                {p.url}
              </a>
            );
          default:
            return null;
        }
      })}
    </>
  );
}

function Itens({ itens, numerada, inicio }: { itens: ItemLista[]; numerada: boolean; inicio?: number }) {
  const conteudo = itens.map((it, i) => (
    <li key={i} className={it.marcar ? "tf-marcar" : undefined}>
      {it.marcar && <span className="tf-caixinha" aria-hidden />}
      <span>
        <Linha partes={it.conteudo} />
      </span>
      {it.subitens.length > 0 && <Itens itens={it.subitens} numerada={it.subNumerada} />}
    </li>
  ));
  return numerada ? (
    <ol className="tf-lista tf-lista--numerada" start={inicio && inicio !== 1 ? inicio : undefined}>
      {conteudo}
    </ol>
  ) : (
    <ul className="tf-lista">{conteudo}</ul>
  );
}

const CAIXAS = {
  resumo: { rotulo: "Para guardar", icone: "estrela", apoio: "" },
  atividades: { rotulo: "Atividades e reflexão", icone: "broto", apoio: "Para pensar e conversar no encontro." },
} as const;

/**
 * Nível HTML (h4, h5...) de cada título, na ordem em que aparecem: ## logo abaixo do título da aula,
 * ### um abaixo, e nunca pulando nível (um ### antes de qualquer ## também vira h4), para leitores de tela.
 */
function niveisDosTitulos(blocos: Bloco[], nivelTitulo: number): Map<Bloco, number> {
  const mapa = new Map<Bloco, number>();
  let anterior = nivelTitulo - 1;
  const andar = (lista: Bloco[]) => {
    for (const b of lista) {
      if (b.t === "titulo") {
        const desejado = nivelTitulo + (b.nivel - 2);
        anterior = Math.min(6, desejado, anterior + 1);
        mapa.set(b, anterior);
      } else if (b.t === "caixa") {
        andar(b.blocos);
      }
    }
  };
  andar(blocos);
  return mapa;
}

function Blocos({ blocos, niveis }: { blocos: Bloco[]; niveis: Map<Bloco, number> }) {
  return (
    <>
      {blocos.map((b, i) => {
        switch (b.t) {
          case "titulo": {
            const nivel = niveis.get(b) ?? 4;
            const Tag = `h${nivel}` as "h4";
            return (
              <Tag key={i} className={`tf-titulo tf-titulo--${b.nivel}`}>
                <Linha partes={b.conteudo} />
              </Tag>
            );
          }
          case "paragrafo":
            return (
              <p key={i} className="tf-paragrafo">
                {b.linhas.map((l, j) => (
                  <React.Fragment key={j}>
                    {j > 0 && <br />}
                    <Linha partes={l} />
                  </React.Fragment>
                ))}
              </p>
            );
          case "citacao":
            return (
              <figure key={i} className="tf-citacao">
                <blockquote>
                  <Linha partes={b.conteudo} />
                </blockquote>
                {b.referencia && <figcaption>{b.referencia}</figcaption>}
              </figure>
            );
          case "lista":
            return <Itens key={i} itens={b.itens} numerada={b.numerada} inicio={b.inicio} />;
          case "tabela":
            return (
              // Rola de lado no celular: precisa receber foco para rolar pelo teclado
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              <div key={i} className="tf-tabela" role="region" aria-label="Tabela" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      {b.cabecalho.map((c, j) => (
                        <th key={j} scope="col">
                          <Linha partes={c} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.linhas.map((l, j) => (
                      <tr key={j}>
                        {l.map((c, k) => (
                          <td key={k}>
                            <Linha partes={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "caixa": {
            const c = CAIXAS[b.tipo];
            return (
              // group (não aside): fica dentro do conteúdo da página, sem virar um marco à parte
              <div key={i} className={`tf-caixa tf-caixa--${b.tipo}`} role="group" aria-label={c.rotulo}>
                <p className="tf-caixa__rotulo" aria-hidden>
                  <Icone nome={c.icone} tamanho={16} /> {c.rotulo}
                </p>
                {c.apoio && <p className="tf-caixa__apoio">{c.apoio}</p>}
                <Blocos blocos={b.blocos} niveis={niveis} />
              </div>
            );
          }
          default:
            return null;
        }
      })}
    </>
  );
}

interface Props {
  texto: string;
  /** Nível do primeiro título (##) do texto. Ex.: a aula é h3, então os títulos começam em h4. */
  nivelTitulo?: number;
  className?: string;
}

/** Mostra o texto formatado da aula. Texto simples (sem marcações) continua aparecendo como antes. */
const TextoFormatado: React.FC<Props> = ({ texto, nivelTitulo = 4, className }) => {
  const blocos = useMemo(() => lerTextoFormatado(texto), [texto]);
  const niveis = useMemo(() => niveisDosTitulos(blocos, nivelTitulo), [blocos, nivelTitulo]);
  return (
    <div className={`tf${className ? ` ${className}` : ""}`}>
      <Blocos blocos={blocos} niveis={niveis} />
    </div>
  );
};

export default TextoFormatado;
