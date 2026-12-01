import React from "react";
import { Link } from "react-router-dom";
import Header from "../layout/Header";
import Footer from "../layout/Footer";
import Icone, { type NomeIcone } from "../ui/Icone";
import simbolo from "../../assets/logo_mark.png";
import "../../style/Portal.css";
import "../../style/portalInicio.css";

export interface AtalhoPortal {
  to: string;
  titulo: string;
  descricao: string;
  icone: NomeIcone;
}

export interface GrupoPortal {
  titulo: string;
  /** Uma frase sobre a área, embaixo do título */
  resumo?: string;
  atalhos: AtalhoPortal[];
}

/** Painel de abertura das páginas do Portal (usado no Staff): etiquetas nos cantos, título condensado e, se houver, foto ao fundo. */
export function AberturaPortal({
  etiqueta,
  titulo,
  descricao,
  foto,
}: {
  etiqueta: string;
  titulo: React.ReactNode;
  descricao?: string;
  foto?: string;
}) {
  return (
    <section className={`pt-abertura${foto ? "" : " pt-abertura--sem-foto"}`} aria-labelledby="pt-titulo">
      {foto && <div className="pt-abertura__foto" style={{ backgroundImage: `url(${foto})` }} aria-hidden />}
      <p className="pt-cantos" aria-hidden>
        <span>Casa dos Discípulos</span>
        <span>{etiqueta}</span>
      </p>
      <div className="pt-abertura__texto">
        <h1 id="pt-titulo">{titulo}</h1>
        {descricao && <p>{descricao}</p>}
      </div>
    </section>
  );
}

/**
 * Início do Portal do Discípulo (membro, líder e administração).
 * Abertura em azul-marinho só com tipografia e o símbolo da Casa, e as áreas como um diretório:
 * cada área é um painel com a lista das suas opções (ícone, nome, descrição), fácil de ler de uma vez.
 */
export default function PortalInicio({
  area,
  descricao,
  grupos,
  antesDosGrupos,
}: {
  /** Etiqueta da abertura: "Área do discípulo" ou "Área administrativa" */
  area: string;
  descricao: string;
  grupos: GrupoPortal[];
  /** Conteúdo entre a abertura e as áreas (ex.: resumo personalizado) */
  antesDosGrupos?: React.ReactNode;
}) {
  return (
    <div className="pt pi">
      <Header />

      <main id="main-content" className="pi-corpo" tabIndex={-1}>
        <section className="pi-abertura" aria-labelledby="pi-titulo">
          <img className="pi-abertura__simbolo" src={simbolo} alt="" aria-hidden />
          <p className="pi-etiqueta">
            <span className="pi-etiqueta__ponto" aria-hidden />
            {area}
          </p>
          <h1 id="pi-titulo" className="pi-abertura__titulo">
            Portal do <em>Discípulo</em>
          </h1>
          <p className="pi-abertura__descricao">{descricao}</p>
        </section>

        {antesDosGrupos}

        <section className="pi-areas" aria-labelledby="pi-areas-titulo">
          <div className="pi-areas__cabeca">
            <h2 id="pi-areas-titulo" className="pi-areas__titulo">
              O que você quer fazer?
            </h2>
            <p className="pi-areas__dica">Escolha uma opção. O menu “Portal do Discípulo”, no topo, leva aos mesmos lugares.</p>
          </div>

          <div className="pi-grade">
            {grupos.map((g, i) => {
              const id = `pi-grupo-${i}`;
              return (
                <section key={g.titulo} className="pi-grupo" aria-labelledby={id}>
                  <header className="pi-grupo__cabeca">
                    <span className="pi-grupo__numero" aria-hidden>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <h3 id={id} className="pi-grupo__titulo">
                      {g.titulo}
                    </h3>
                    {g.resumo && <p className="pi-grupo__resumo">{g.resumo}</p>}
                  </header>
                  <ul className="pi-lista">
                    {g.atalhos.map((a) => (
                      <li key={a.to}>
                        <Link to={a.to} className="pi-opcao">
                          <span className="pi-opcao__icone" aria-hidden>
                            <Icone nome={a.icone} tamanho={20} />
                          </span>
                          <span className="pi-opcao__texto">
                            <span className="pi-opcao__nome">{a.titulo}</span>
                            <span className="pi-opcao__desc">{a.descricao}</span>
                          </span>
                          <Icone nome="proximo" tamanho={18} className="pi-opcao__seta" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
