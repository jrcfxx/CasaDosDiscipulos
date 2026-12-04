import React, { useCallback, useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import Header from "../components/layout/Header";
import Footer from "../components/layout/Footer";
import Toast from "../components/ui/Toast";
import ConfirmModal from "../components/ui/ConfirmModal";
import BibliaVerseCard from "../components/BibliaVerseCard";
import Icone from "../components/ui/Icone";
import falaAiService, { type FalaAiComentario, type FalaAiPost } from "../services/falaAiService";
import { ASSETS_BASE } from "../config/api";
import { useAuth } from "../hooks/useAuth";
import { getErrorMessage } from "../utils/errorUtils";
import "../style/FalaAiDiscipulo.css";

const urlDe = (caminho: string | null) =>
  !caminho ? null : caminho.startsWith("http") ? caminho : `${ASSETS_BASE}${caminho}`;

const iniciais = (nome: string) =>
  (nome || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

/** "Hoje", "Ontem" ou "4 de dezembro" (com o ano se não for o atual) */
function quando(s: string) {
  const d = new Date(s);
  const hoje = new Date();
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);
  if (d.toDateString() === hoje.toDateString()) return "Hoje";
  if (d.toDateString() === ontem.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    year: d.getFullYear() !== hoje.getFullYear() ? "numeric" : undefined,
  });
}

/** Dia da semana por extenso para o selo do destaque: "quinta-feira, 4 de dezembro" */
const diaCompleto = (s: string) =>
  new Date(s).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

/** Para comentários: "agora", "há 5 min", "há 2 h", senão a data */
function haQuanto(s: string) {
  const min = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  return quando(s);
}

const Avatar: React.FC<{ nome: string; foto: string | null; tamanho?: "p" | "m" }> = ({ nome, foto, tamanho = "m" }) => {
  const url = urlDe(foto);
  return url ? (
    <img className={`fa-avatar fa-avatar--${tamanho}`} src={url} alt="" loading="lazy" />
  ) : (
    <span className={`fa-avatar fa-avatar--${tamanho} fa-avatar--iniciais`} aria-hidden>
      {iniciais(nome)}
    </span>
  );
};

type Exclusao =
  | { tipo: "post"; post: FalaAiPost }
  | { tipo: "comentario"; post: FalaAiPost; comentario: FalaAiComentario };

interface PropsPalavra {
  post: FalaAiPost;
  destaque?: boolean;
  podeExcluir: (idAutor: number) => boolean;
  onExcluir: (e: Exclusao) => void;
  onComentar: (idPost: number, texto: string) => Promise<boolean>;
}

/** Uma Palavra do dia: em destaque (a mais recente) ou recolhida (as anteriores) */
const Palavra: React.FC<PropsPalavra> = ({ post, destaque = false, podeExcluir, onExcluir, onComentar }) => {
  const [aberta, setAberta] = useState(destaque);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const id = useId();
  const comentarios = post.comentarios ?? [];
  const imagem = urlDe(post.imagem_url);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    if (await onComentar(post.id_post, texto.trim())) setTexto("");
    setEnviando(false);
  };

  return (
    <article
      className={`fa-palavra ${destaque ? "fa-palavra--destaque" : ""} ${aberta ? "is-aberta" : ""}`}
      aria-labelledby={`${id}-titulo`}
    >
      <header className="fa-palavra__topo">
        <span className="fa-selo">
          <Icone nome="sol" tamanho={14} />
          {!destaque
            ? quando(post.data_publicacao)
            : ["Hoje", "Ontem"].includes(quando(post.data_publicacao))
              ? `${quando(post.data_publicacao)} · ${diaCompleto(post.data_publicacao)}`
              : diaCompleto(post.data_publicacao)}
        </span>
        {podeExcluir(post.id_usuario) && (
          <button
            type="button"
            className="fa-excluir"
            onClick={() => onExcluir({ tipo: "post", post })}
            aria-label={`Excluir a palavra ${post.titulo ? `“${post.titulo}”` : `de ${quando(post.data_publicacao)}`}`}
          >
            <Icone nome="lixeira" tamanho={15} />
            <span>Excluir</span>
          </button>
        )}
      </header>

      <h2 id={`${id}-titulo`} className="fa-palavra__titulo">
        {post.titulo || (post.referencia ? post.referencia : "Palavra do dia")}
      </h2>

      <p className="fa-autor">
        <Avatar nome={post.autor_nome} foto={post.autor_foto} tamanho="p" />
        <span>
          por <strong>{post.autor_nome}</strong>
        </span>
      </p>

      {!aberta ? (
        <>
          <p className="fa-palavra__resumo">{post.conteudo}</p>
          <button
            type="button"
            className="fa-abrir"
            onClick={() => setAberta(true)}
            aria-expanded={false}
            aria-controls={`${id}-corpo`}
          >
            Ler e comentar
            <span className="fa-abrir__conta">
              <Icone nome="conversa" tamanho={14} />
              {comentarios.length}
            </span>
          </button>
        </>
      ) : (
        <div id={`${id}-corpo`} className="fa-palavra__corpo">
          {imagem && (
            <figure className="fa-palavra__imagem">
              <img src={imagem} alt={post.titulo ? `Imagem: ${post.titulo}` : "Imagem da palavra do dia"} />
            </figure>
          )}
          {post.referencia && (
            <BibliaVerseCard referencia={post.referencia} autoReveal className="biblia-verse-card--feed" />
          )}
          <div className="fa-palavra__texto">
            {post.conteudo.split("\n").map((p, i) => (p.trim() ? <p key={i}>{p}</p> : null))}
          </div>

          <section className="fa-comentarios" aria-labelledby={`${id}-coment`}>
            <h3 id={`${id}-coment`} className="fa-comentarios__titulo">
              {comentarios.length === 0
                ? "Comentários"
                : `${comentarios.length} ${comentarios.length === 1 ? "comentário" : "comentários"}`}
            </h3>

            {comentarios.length === 0 ? (
              <p className="fa-comentarios__vazio">Ninguém comentou ainda. Conte o que essa palavra falou com você.</p>
            ) : (
              <ul className="fa-comentarios__lista">
                {comentarios.map((c) => (
                  <li key={c.id_comentario} className="fa-comentario">
                    <Avatar nome={c.autor_nome} foto={c.autor_foto} tamanho="p" />
                    <div className="fa-comentario__balao">
                      <p className="fa-comentario__quem">
                        <strong>{c.autor_nome}</strong>
                        <span>{haQuanto(c.created_at)}</span>
                      </p>
                      <p className="fa-comentario__texto">{c.texto}</p>
                    </div>
                    {podeExcluir(c.id_usuario) && (
                      <button
                        type="button"
                        className="fa-excluir fa-excluir--mini"
                        onClick={() => onExcluir({ tipo: "comentario", post, comentario: c })}
                        aria-label={`Excluir o comentário de ${c.autor_nome}`}
                        title="Excluir comentário"
                      >
                        <Icone nome="lixeira" tamanho={14} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <form className="fa-comentar" onSubmit={enviar}>
              <label htmlFor={`${id}-texto`} className="sr-only">
                Seu comentário
              </label>
              <textarea
                id={`${id}-texto`}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="O que essa palavra falou com você?"
                rows={2}
                maxLength={1000}
              />
              <button type="submit" className="fa-botao fa-botao--claro" disabled={!texto.trim() || enviando} aria-busy={enviando}>
                {enviando ? (
                  <>
                    <span className="btn-spinner" aria-hidden />
                    Enviando…
                  </>
                ) : (
                  "Comentar"
                )}
              </button>
            </form>
          </section>

          {!destaque && (
            <button type="button" className="fa-abrir fa-abrir--fechar" onClick={() => setAberta(false)}>
              Recolher
            </button>
          )}
        </div>
      )}
    </article>
  );
};

/**
 * Fala Aí, Discípulo (/usuario/fala-ai) — a Palavra do dia da Casa.
 * A mais recente aparece em destaque; as anteriores ficam numa grade recolhida.
 * Cada pessoa pode excluir o que escreveu; o administrador pode excluir qualquer post ou comentário.
 */
const FalaAiDiscipulo: React.FC = () => {
  const { user, isAdmin, isLider } = useAuth();
  const podePublicar = isAdmin || isLider;
  const [posts, setPosts] = useState<FalaAiPost[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState(false);
  const [aExcluir, setAExcluir] = useState<Exclusao | null>(null);
  const [toast, setToast] = useState<{ texto: string; tipo: "success" | "error" } | null>(null);

  const carregar = useCallback(async () => {
    try {
      setPosts(await falaAiService.listarPosts());
      setErroCarga(false);
    } catch {
      setErroCarga(true);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const podeExcluir = (idAutor: number) => isAdmin || (!!user && Number(user.id_usuario) === Number(idAutor));

  const comentar = async (idPost: number, texto: string) => {
    try {
      const novo = await falaAiService.adicionarComentario(idPost, texto);
      setPosts((lista) =>
        lista.map((p) =>
          p.id_post === idPost
            ? { ...p, comentarios: [...(p.comentarios ?? []), novo], total_comentarios: (p.total_comentarios ?? 0) + 1 }
            : p
        )
      );
      return true;
    } catch (e) {
      setToast({ texto: getErrorMessage(e, "Não foi possível enviar o comentário. Tente de novo."), tipo: "error" });
      return false;
    }
  };

  const confirmarExclusao = async () => {
    if (!aExcluir) return;
    try {
      if (aExcluir.tipo === "post") {
        await falaAiService.excluirPost(aExcluir.post.id_post);
        setPosts((lista) => lista.filter((p) => p.id_post !== aExcluir.post.id_post));
        setToast({ texto: "Palavra excluída.", tipo: "success" });
      } else {
        const { post, comentario } = aExcluir;
        await falaAiService.excluirComentario(comentario.id_comentario);
        setPosts((lista) =>
          lista.map((p) =>
            p.id_post === post.id_post
              ? {
                  ...p,
                  comentarios: (p.comentarios ?? []).filter((c) => c.id_comentario !== comentario.id_comentario),
                  total_comentarios: Math.max(0, (p.total_comentarios ?? 1) - 1),
                }
              : p
          )
        );
        setToast({ texto: "Comentário excluído.", tipo: "success" });
      }
    } catch (e) {
      setToast({ texto: getErrorMessage(e, "Não foi possível excluir. Tente de novo."), tipo: "error" });
    } finally {
      setAExcluir(null);
    }
  };

  const [destaque, ...anteriores] = posts;
  const ehMeu = (idAutor: number) => !!user && Number(user.id_usuario) === Number(idAutor);

  const mensagemExclusao = (() => {
    if (!aExcluir) return "";
    if (aExcluir.tipo === "post") {
      const deOutro = !ehMeu(aExcluir.post.id_usuario);
      return `${deOutro ? `Esta palavra foi escrita por ${aExcluir.post.autor_nome}. ` : ""}Ela sai do Fala Aí para todo mundo, junto com os comentários. Não dá para desfazer.`;
    }
    const deOutro = !ehMeu(aExcluir.comentario.id_usuario);
    return `${deOutro ? `Este comentário é de ${aExcluir.comentario.autor_nome}. ` : ""}Ele some para todo mundo. Não dá para desfazer.`;
  })();

  return (
    <div className="fa page-with-fixed-header">
      <Header />
      <main id="main-content" className="fa-main" tabIndex={-1}>
        <section className="fa-abertura" aria-labelledby="fa-titulo">
          <div className="fa-abertura__cantos" aria-hidden>
            <span>Fala Aí, Discípulo</span>
            <span>Casa dos Discípulos</span>
          </div>
          <h1 id="fa-titulo" className="fa-abertura__titulo">
            Palavra <em>do dia.</em>
          </h1>
          <p className="fa-abertura__texto">
            Uma palavra curta para começar o dia com Deus. Leia, medite e conte nos comentários o que tocou você.
          </p>
          {podePublicar && (
            <Link to="/usuario/fala-ai/admin" className="fa-botao fa-botao--claro">
              <Icone nome="editar" tamanho={16} />
              Escrever a palavra de hoje
            </Link>
          )}
        </section>

        {carregando ? (
          <div className="fa-palavra fa-palavra--destaque fa-esqueleto" aria-busy="true" aria-label="Carregando a palavra do dia">
            <span />
            <span />
            <span />
          </div>
        ) : erroCarga ? (
          <div className="fa-vazio" role="alert">
            <p>Não foi possível carregar a palavra do dia.</p>
            <button type="button" className="fa-botao" onClick={() => { setCarregando(true); carregar(); }}>
              Tentar de novo
            </button>
          </div>
        ) : !destaque ? (
          <div className="fa-vazio">
            <Icone nome="sol" tamanho={28} />
            <p>Ainda não há palavra do dia publicada.</p>
            {podePublicar && (
              <Link to="/usuario/fala-ai/admin" className="fa-botao fa-botao--claro">
                Escrever a primeira
              </Link>
            )}
          </div>
        ) : (
          <>
            <Palavra post={destaque} destaque podeExcluir={podeExcluir} onExcluir={setAExcluir} onComentar={comentar} />

            {anteriores.length > 0 && (
              <section className="fa-anteriores" aria-labelledby="fa-anteriores">
                <h2 id="fa-anteriores" className="fa-anteriores__titulo">
                  Palavras anteriores
                </h2>
                <div className="fa-grade">
                  {anteriores.map((p) => (
                    <Palavra key={p.id_post} post={p} podeExcluir={podeExcluir} onExcluir={setAExcluir} onComentar={comentar} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <ConfirmModal
        open={!!aExcluir}
        title={aExcluir?.tipo === "comentario" ? "Excluir comentário?" : "Excluir esta palavra?"}
        message={mensagemExclusao}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        variant="danger"
        textoCarregando="Excluindo…"
        onConfirm={confirmarExclusao}
        onCancel={() => setAExcluir(null)}
      />

      {toast && <Toast message={toast.texto} onClose={() => setToast(null)} variant={toast.tipo} />}
      <Footer />
    </div>
  );
};

export default FalaAiDiscipulo;
