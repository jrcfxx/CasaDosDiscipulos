import { useFotoSite } from "../hooks/useFotoSite";
import React from "react";
import HeaderHome from "../components/layout/HeaderHome";
import Footer from "../components/layout/Footer";
import "../style/homeModerna.css";
import "../style/escolaDiscipulos.css";


const TELEFONE = "31 97557-1897";
const WHATSAPP = "https://wa.me/5531975571897";

const TRILHA: { etapa: string; cursos: { numero: string; nome: string }[] }[] = [
  {
    etapa: "Básico",
    cursos: [
      { numero: "01", nome: "Bem-vindo à Casa" },
      { numero: "02", nome: "Intensa devoção" },
      { numero: "03", nome: "O Discípulo e a cruz" },
    ],
  },
  {
    etapa: "Avançado",
    cursos: [
      { numero: "04", nome: "Seguindo o Mestre" },
      { numero: "05", nome: "Dons, ministérios e serviços" },
      { numero: "06", nome: "Uma igreja para a cidade" },
      { numero: "07", nome: "Reino e batalha espiritual" },
      { numero: "08", nome: "Introdução à escatologia" },
      { numero: "09", nome: "Liderando um pequeno grupo" },
      { numero: "10", nome: "Liderança cristã" },
    ],
  },
];

/** Escola de Discípulos (/escola-de-discipulos): a grade da trilha de crescimento e o contato. */
const EscolaDiscipulos: React.FC = () => {
  const fotoAbertura = useFotoSite("escola-abertura");
  return (
  <div className="hm">
    <HeaderHome />

    <main id="main-content" tabIndex={-1} className="hm-paineis">
      <section className="hm-painel hm-painel--hero hm-painel--hero-curto" aria-labelledby="ed-titulo">
        <div className="hm-painel__foto" style={fotoAbertura.estilo} aria-hidden />
        <div className="hm-painel__veu hm-painel__veu--forte" aria-hidden />
        <p className="hm-cantos" aria-hidden>
          <span>Escola de Discípulos</span>
          <span>Trilha de crescimento</span>
        </p>
        <div className="hm-painel__conteudo">
          <p className="hm-pre">Escola de Discípulos</p>
          <h1 id="ed-titulo" className="hm-display hm-display--gigante">
            Trilha de <em>crescimento</em>
          </h1>
          <p className="hm-frase">
            “Precisamos conhecer a verdade para vivê-la, então não perca tempo: estude!”
          </p>
        </div>
      </section>

      <section className="hm-painel hm-painel--programacao" aria-labelledby="ed-grade">
        <p className="hm-cantos" aria-hidden>
          <span>Grade de ensino</span>
          <span>10 discipulados</span>
        </p>
        <div className="hm-painel__conteudo ed-conteudo">
          <h2 id="ed-grade" className="hm-display">
            Nossa <em>grade</em>
          </h2>

          <div className="ed-etapas">
            {TRILHA.map((t) => (
              <section key={t.etapa} className="ed-etapa" aria-labelledby={`ed-${t.etapa}`}>
                <h3 id={`ed-${t.etapa}`} className="ed-etapa__titulo">
                  {t.etapa}
                </h3>
                <ol className="ed-cursos">
                  {t.cursos.map((c) => (
                    <li key={c.numero}>
                      <span className="ed-cursos__numero" aria-hidden>
                        {c.numero}
                      </span>
                      <span className="ed-cursos__nome">
                        <span className="ed-cursos__rotulo">Discipulado {Number(c.numero)}</span>
                        {c.nome}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            ))}

            <section className="ed-etapa ed-etapa--outros" aria-labelledby="ed-outros">
              <h3 id="ed-outros" className="ed-etapa__titulo">
                Outros cursos temáticos
              </h3>
              <p className="hm-frase hm-frase--suave">
                Além da trilha, a Escola oferece cursos sobre temas específicos ao longo do ano.
              </p>
            </section>
          </div>

          <div className="ed-contato">
            <p className="hm-frase">
              Quer saber mais? Fale com a gente pelo WhatsApp <strong>{TELEFONE}</strong>.
            </p>
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="hm-pilula hm-pilula--ouro">
              Chamar no WhatsApp <span className="sr-only">(abre em nova aba)</span>
            </a>
          </div>
        </div>
      </section>
    </main>

    <Footer />
  </div>
  );
};

export default EscolaDiscipulos;
