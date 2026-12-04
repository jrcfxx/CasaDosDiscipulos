import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import PaginaSecretaria from "../components/secretaria/PaginaSecretaria";
import ConfirmModal from "../components/ui/ConfirmModal";
import Toast from "../components/ui/Toast";
import Icone from "../components/ui/Icone";
import { LUGARES_FOTO, LUGAR_POR_CHAVE, type ChaveFoto, type FormatoFoto, type LugarFoto } from "../config/fotosSite";
import fotoSiteService, { type FotoAnterior, type LugarAdmin } from "../services/fotoSiteService";
import { recarregarFotosSite } from "../hooks/useFotoSite";
import { ASSETS_BASE } from "../config/api";
import "../style/fotosSite.css";

const TIPOS = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 15;
const LADO_MINIMO = 800;
const LADO_BOM = 1600;

/** Proporção aproximada de cada lugar no computador e no celular (para a prévia) */
const PROPORCAO: Record<FormatoFoto, { computador: string; celular: string }> = {
  abertura: { computador: "16 / 7", celular: "3 / 4" },
  cartao: { computador: "16 / 10", celular: "4 / 5" },
  entrada: { computador: "3 / 4", celular: "6 / 5" },
};

const absoluta = (url: string) => (/^(https?:|blob:|data:)/.test(url) || url.startsWith("/assets") || url.startsWith("/src") ? url : `${ASSETS_BASE}${url}`);
const dataCurta = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";

interface Rascunho {
  arquivo: File | null;
  /** Endereço local da foto escolhida (antes de enviar) */
  urlLocal: string | null;
  foco: [number, number];
  descricao: string;
  avisos: string[];
}

/** Foto em uso no lugar: a trocada (servidor) ou a original do sistema */
function fotoAtual(lugar: LugarFoto, dados?: LugarAdmin) {
  if (dados?.personalizada && dados.url) {
    return { url: absoluta(dados.url), foco: [dados.foco_x ?? 50, dados.foco_y ?? 50] as [number, number], descricao: dados.descricao ?? "" };
  }
  return { url: lugar.padrao, foco: lugar.focoPadrao, descricao: "" };
}

// ------------------------------------------------------------------ prévia
function Previa({ lugar, url, foco, aparelho }: { lugar: LugarFoto; url: string; foco: [number, number]; aparelho: "computador" | "celular" }) {
  return (
    <figure className={`fs-previa fs-previa--${aparelho}`}>
      <figcaption className="fs-previa__rotulo">
        <Icone nome={aparelho === "computador" ? "projecao" : "celular"} tamanho={14} />
        {aparelho === "computador" ? "No computador" : "No celular"}
      </figcaption>
      <div className={`fs-moldura fs-moldura--${aparelho}`}>
        <div
          className={`fs-painel fs-painel--${lugar.formato}`}
          style={{ aspectRatio: PROPORCAO[lugar.formato][aparelho] }}
          role="img"
          aria-label={`Prévia ${aparelho === "computador" ? "no computador" : "no celular"}: ${lugar.pagina}, ${lugar.nome}`}
        >
          <div className="fs-painel__foto" style={{ backgroundImage: `url(${url})`, backgroundPosition: `${foco[0]}% ${foco[1]}%` }} />
          <div className="fs-painel__veu" />
          <p className="fs-painel__cantos" aria-hidden>
            <span>{lugar.previa.cantos[0]}</span>
            <span>{lugar.previa.cantos[1]}</span>
          </p>
          <p className="fs-painel__titulo" aria-hidden>
            {lugar.previa.titulo} <em>{lugar.previa.destaque}</em>
          </p>
        </div>
      </div>
    </figure>
  );
}

// ------------------------------------------------------------------ ponto de interesse
function PontoDeInteresse({ url, foco, onChange }: { url: string; foco: [number, number]; onChange: (f: [number, number]) => void }) {
  const area = useRef<HTMLDivElement>(null);
  const arrastando = useRef(false);

  const mover = (e: React.PointerEvent) => {
    const r = area.current?.getBoundingClientRect();
    if (!r) return;
    const x = Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100));
    onChange([Math.round(x), Math.round(y)]);
  };

  return (
    <div className="fs-foco">
      <div
        ref={area}
        className="fs-foco__area"
        onPointerDown={(e) => {
          arrastando.current = true;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          mover(e);
        }}
        onPointerMove={(e) => arrastando.current && mover(e)}
        onPointerUp={() => (arrastando.current = false)}
        onPointerCancel={() => (arrastando.current = false)}
      >
        <img src={url} alt="" draggable={false} />
        <span className="fs-foco__ponto" style={{ left: `${foco[0]}%`, top: `${foco[1]}%` }} aria-hidden />
      </div>
      {/* Alternativa acessível ao clique (teclado e leitores de tela) */}
      <div className="fs-foco__controles">
        <label>
          <span>Esquerda ↔ direita</span>
          <input type="range" min={0} max={100} value={foco[0]} onChange={(e) => onChange([Number(e.target.value), foco[1]])} />
        </label>
        <label>
          <span>Topo ↕ base</span>
          <input type="range" min={0} max={100} value={foco[1]} onChange={(e) => onChange([foco[0], Number(e.target.value)])} />
        </label>
      </div>
    </div>
  );
}

/** Confere tipo, tamanho e dimensões antes de enviar. Devolve erro (bloqueia) ou avisos. */
function conferirArquivo(arquivo: File, lugar: LugarFoto): Promise<{ erro?: string; avisos: string[]; url?: string }> {
  if (!TIPOS.includes(arquivo.type)) return Promise.resolve({ erro: "Escolha uma foto em JPG, PNG ou WebP.", avisos: [] });
  if (arquivo.size > MAX_MB * 1024 * 1024) return Promise.resolve({ erro: `A foto passa de ${MAX_MB} MB. Escolha uma menor.`, avisos: [] });
  const url = URL.createObjectURL(arquivo);
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      const { naturalWidth: w, naturalHeight: h } = img;
      if (Math.max(w, h) < LADO_MINIMO) {
        URL.revokeObjectURL(url);
        ok({ erro: `Essa foto é pequena demais (${w}×${h}). Use uma com pelo menos ${LADO_MINIMO} pixels no lado maior.`, avisos: [] });
        return;
      }
      const avisos: string[] = [];
      if (Math.max(w, h) < LADO_BOM) avisos.push("A foto é um pouco pequena e pode ficar borrada em telas grandes.");
      if (lugar.formato !== "entrada" && h > w) avisos.push("É uma foto em pé num espaço deitado: marque o ponto principal e confira o recorte nas prévias.");
      ok({ avisos, url });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      ok({ erro: "Não foi possível abrir essa foto. Tente outra.", avisos: [] });
    };
    img.src = url;
  });
}

// ------------------------------------------------------------------ página
const FotosSiteAdmin: React.FC = () => {
  const [dados, setDados] = useState<LugarAdmin[] | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [sel, setSel] = useState<ChaveFoto>(LUGARES_FOTO[0].chave);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [erro, setErro] = useState("");
  const [arrastandoArquivo, setArrastandoArquivo] = useState(false);
  const [trocarPara, setTrocarPara] = useState<ChaveFoto | null>(null);
  const [confirmarOriginal, setConfirmarOriginal] = useState(false);
  const [usarAnterior, setUsarAnterior] = useState<FotoAnterior | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; tipo: "success" | "error" } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fotoSiteService.listar().then(setDados).catch((e) => setErroCarga(e.message));
  }, []);

  const lugar = LUGAR_POR_CHAVE[sel];
  const info = dados?.find((d) => d.chave === sel);
  const atual = fotoAtual(lugar, info);
  const mudou =
    !!rascunho &&
    (!!rascunho.arquivo ||
      rascunho.foco[0] !== atual.foco[0] ||
      rascunho.foco[1] !== atual.foco[1] ||
      rascunho.descricao.trim() !== (atual.descricao || ""));

  // Sair da página com mudança não salva: o navegador pergunta
  useEffect(() => {
    if (!mudou) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", antes);
    return () => window.removeEventListener("beforeunload", antes);
  }, [mudou]);

  // Libera a foto local ao trocar/descartar
  useEffect(() => () => {
    if (rascunho?.urlLocal) URL.revokeObjectURL(rascunho.urlLocal);
  }, [rascunho?.urlLocal]);

  const descartar = useCallback(() => {
    setRascunho(null);
    setErro("");
  }, []);

  const abrirLugar = (chave: ChaveFoto) => {
    if (chave === sel) return;
    if (mudou) {
      setTrocarPara(chave);
      return;
    }
    descartar();
    setSel(chave);
    if (window.matchMedia("(max-width: 980px)").matches) {
      setTimeout(() => editor.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  };

  const escolherArquivo = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    setErro("");
    const r = await conferirArquivo(arquivo, lugar);
    if (r.erro) {
      setErro(r.erro);
      return;
    }
    setRascunho({ arquivo, urlLocal: r.url!, foco: [50, 40], descricao: "", avisos: r.avisos });
  };

  const ajustarAtual = () => setRascunho({ arquivo: null, urlLocal: null, foco: atual.foco, descricao: atual.descricao, avisos: [] });

  const salvar = async () => {
    if (!rascunho || !mudou) return;
    setSalvando(true);
    setErro("");
    setProgresso(0);
    try {
      const ajuste = { foco_x: rascunho.foco[0], foco_y: rascunho.foco[1], descricao: rascunho.descricao.trim() };
      const lista = rascunho.arquivo
        ? await fotoSiteService.trocar(sel, rascunho.arquivo, ajuste, setProgresso)
        : await fotoSiteService.ajustar(sel, ajuste);
      setDados(lista);
      setRascunho(null);
      recarregarFotosSite();
      setAviso({ texto: "Foto publicada! Ela já aparece no site.", tipo: "success" });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  };

  const executar = async (acao: () => Promise<LugarAdmin[]>, mensagem: string) => {
    try {
      setDados(await acao());
      setRascunho(null);
      recarregarFotosSite();
      setAviso({ texto: mensagem, tipo: "success" });
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : "Não foi possível salvar.", tipo: "error" });
    }
  };

  const grupos = useMemo(() => {
    const mapa = new Map<string, LugarFoto[]>();
    for (const l of LUGARES_FOTO) {
      if (!mapa.has(l.pagina)) mapa.set(l.pagina, []);
      mapa.get(l.pagina)!.push(l);
    }
    return [...mapa.entries()];
  }, []);

  const trocadas = dados?.filter((d) => d.personalizada).length ?? 0;
  const urlPrevia = rascunho?.urlLocal ?? atual.url;
  const focoPrevia = rascunho?.foco ?? atual.foco;

  return (
    <PaginaSecretaria
      area="Administração"
      titulo="Fotos do site"
      icone="imagem"
      descricao="Troque as fotos que aparecem no site da Casa. Você vê como fica no computador e no celular antes de publicar."
      abas={[]}
      numeros={[
        { valor: LUGARES_FOTO.length, rotulo: "lugares com foto" },
        { valor: trocadas, rotulo: trocadas === 1 ? "foto trocada" : "fotos trocadas" },
      ]}
    >
      <ol className="fs-passos" aria-label="Como funciona">
        <li><span>1</span> Escolha o lugar na lista</li>
        <li><span>2</span> Envie a foto nova</li>
        <li><span>3</span> Toque no ponto mais importante (rostos)</li>
        <li><span>4</span> Confira as prévias e publique</li>
      </ol>

      {erroCarga && (
        <p className="fs-erro" role="alert">
          <Icone nome="alerta" tamanho={16} /> {erroCarga}
        </p>
      )}

      <div className="fs">
        {/* ---------- Lugares ---------- */}
        <nav className="fs-lugares" aria-label="Lugares do site com foto">
          {grupos.map(([pagina, lista]) => (
            <section key={pagina} className="fs-grupo" aria-label={pagina}>
              <h2 className="fs-grupo__titulo">{pagina}</h2>
              <ul>
                {lista.map((l) => {
                  const d = dados?.find((x) => x.chave === l.chave);
                  const f = fotoAtual(l, d);
                  const ativo = l.chave === sel;
                  return (
                    <li key={l.chave}>
                      <button
                        type="button"
                        className={`fs-lugar${ativo ? " fs-lugar--ativo" : ""}`}
                        onClick={() => abrirLugar(l.chave)}
                        aria-current={ativo ? "true" : undefined}
                      >
                        <span className="fs-lugar__mini" style={{ backgroundImage: `url(${f.url})`, backgroundPosition: `${f.foco[0]}% ${f.foco[1]}%` }} aria-hidden />
                        <span className="fs-lugar__texto">
                          <span className="fs-lugar__nome">{l.nome}</span>
                          <span className={`fs-lugar__estado${d?.personalizada ? " fs-lugar__estado--trocada" : ""}`}>
                            {d?.personalizada ? `Trocada em ${dataCurta(d.atualizado_em)}` : "Foto original"}
                          </span>
                        </span>
                        <Icone nome="proximo" tamanho={16} className="fs-lugar__seta" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>

        {/* ---------- Editor ---------- */}
        <section className="fs-editor" ref={editor} aria-labelledby="fs-editor-titulo">
          <header className="fs-editor__topo">
            <div>
              <p className="fs-editor__pagina">{lugar.pagina}</p>
              <h2 id="fs-editor-titulo" className="fs-editor__titulo">
                {lugar.nome}
              </h2>
              <p className="fs-editor__onde">{lugar.onde}</p>
            </div>
            <Link to={lugar.caminho} target="_blank" rel="noopener noreferrer" className="fs-link-site">
              Ver no site <Icone nome="abrir" tamanho={14} />
              <span className="sr-only"> (abre em nova aba)</span>
            </Link>
          </header>

          <div className="fs-estado" role="status">
            {rascunho?.arquivo ? (
              <span className="fs-chip fs-chip--rascunho">
                <Icone nome="editar" tamanho={13} /> Prévia da foto nova: ainda não está no site
              </span>
            ) : mudou ? (
              <span className="fs-chip fs-chip--rascunho">
                <Icone nome="editar" tamanho={13} /> Ajuste ainda não publicado
              </span>
            ) : info?.personalizada ? (
              <span className="fs-chip fs-chip--ok">
                <Icone nome="check" tamanho={13} /> No ar desde {dataCurta(info.atualizado_em)}
                {info.atualizado_por ? ` · por ${info.atualizado_por.split(" ")[0]}` : ""}
              </span>
            ) : (
              <span className="fs-chip">Foto original do site</span>
            )}
          </div>

          <div className="fs-previas">
            <Previa lugar={lugar} url={urlPrevia} foco={focoPrevia} aparelho="computador" />
            <Previa lugar={lugar} url={urlPrevia} foco={focoPrevia} aparelho="celular" />
          </div>

          {rascunho ? (
            <div className="fs-ajuste">
              <div className="fs-ajuste__cabeca">
                <h3>Ponto mais importante da foto</h3>
                <p>Toque ou arraste sobre os rostos ou o que não pode ser cortado. As duas prévias acima se ajustam na hora.</p>
              </div>
              <PontoDeInteresse url={urlPrevia} foco={rascunho.foco} onChange={(foco) => setRascunho((r) => (r ? { ...r, foco } : r))} />
              {rascunho.avisos.length > 0 && (
                <ul className="fs-avisos">
                  {rascunho.avisos.map((a) => (
                    <li key={a}>
                      <Icone nome="alerta" tamanho={14} /> {a}
                    </li>
                  ))}
                </ul>
              )}
              <label className="fs-campo">
                <span>Nome da foto <small>(opcional, ajuda a reconhecer depois)</small></span>
                <input
                  type="text"
                  maxLength={200}
                  value={rascunho.descricao}
                  placeholder="Ex.: Culto de Páscoa 2026"
                  onChange={(e) => setRascunho((r) => (r ? { ...r, descricao: e.target.value } : r))}
                />
              </label>
            </div>
          ) : (
            <div
              className={`fs-envio${arrastandoArquivo ? " fs-envio--arrastando" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setArrastandoArquivo(true);
              }}
              onDragLeave={() => setArrastandoArquivo(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastandoArquivo(false);
                escolherArquivo(e.dataTransfer.files?.[0]);
              }}
            >
              <span className="fs-envio__icone" aria-hidden>
                <Icone nome="imagem" tamanho={26} />
              </span>
              <p className="fs-envio__titulo">Arraste uma foto aqui</p>
              <p className="fs-envio__dica">ou</p>
              <button type="button" className="sc-btn sc-btn--primario" onClick={() => entrada.current?.click()}>
                Escolher foto do computador ou celular
              </button>
              <p className="fs-envio__dica">JPG, PNG ou WebP, até {MAX_MB} MB. Prefira fotos deitadas e bem iluminadas.</p>
              {info?.personalizada && (
                <button type="button" className="fs-link" onClick={ajustarAtual}>
                  Só ajustar o enquadramento da foto atual
                </button>
              )}
              <input
                ref={entrada}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  escolherArquivo(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          )}

          {erro && (
            <p className="fs-erro" role="alert">
              <Icone nome="alerta" tamanho={16} /> {erro}
            </p>
          )}

          {rascunho && (
            <div className="fs-acoes">
              <button type="button" className="sc-btn sc-btn--contorno" onClick={descartar} disabled={salvando}>
                Descartar
              </button>
              <button type="button" className="sc-btn sc-btn--primario" onClick={salvar} disabled={salvando || !mudou} aria-busy={salvando}>
                {salvando ? (
                  <>
                    <span className="btn-spinner" aria-hidden /> {rascunho.arquivo && progresso < 100 ? `Enviando ${progresso}%` : "Publicando…"}
                  </>
                ) : (
                  <>
                    <Icone nome="check" tamanho={15} /> Publicar no site
                  </>
                )}
              </button>
            </div>
          )}

          {/* ---------- Histórico ---------- */}
          {(info?.personalizada || (info?.anteriores.length ?? 0) > 0) && !rascunho && (
            <div className="fs-historico">
              <h3>
                <Icone nome="historico" tamanho={16} /> Voltar atrás
              </h3>
              <ul className="fs-historico__lista">
                {info?.personalizada && (
                  <li>
                    <button type="button" className="fs-anterior" onClick={() => setConfirmarOriginal(true)}>
                      <span className="fs-anterior__mini" style={{ backgroundImage: `url(${lugar.padrao})` }} aria-hidden />
                      <span className="fs-anterior__texto">
                        <strong>Foto original</strong>
                        <small>A que veio com o site</small>
                      </span>
                    </button>
                  </li>
                )}
                {info?.anteriores.map((a) => (
                  <li key={a.id}>
                    <button type="button" className="fs-anterior" onClick={() => setUsarAnterior(a)}>
                      <span className="fs-anterior__mini" style={{ backgroundImage: `url(${absoluta(a.url)})`, backgroundPosition: `${a.foco_x}% ${a.foco_y}%` }} aria-hidden />
                      <span className="fs-anterior__texto">
                        <strong>{a.descricao || "Foto anterior"}</strong>
                        <small>Usada até {dataCurta(a.usada_ate)}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <details className="fs-dicas">
            <summary>
              <Icone nome="estrela" tamanho={15} /> Dicas para uma boa foto
            </summary>
            <ul>
              <li>Fotos <strong>deitadas</strong> funcionam melhor nas aberturas e nos cartões.</li>
              <li>Escolha fotos <strong>bem iluminadas</strong>, com pessoas de frente e sorrindo.</li>
              <li>Evite fotos com <strong>texto escrito</strong>: o título do site já fica por cima.</li>
              <li>
                Use só fotos de pessoas que <strong>autorizaram o uso da imagem</strong>. Para crianças, peça a
                autorização dos responsáveis.
              </li>
              <li>O sistema ajusta o tamanho sozinho e apaga a localização (GPS) que a foto possa ter.</li>
            </ul>
          </details>
        </section>
      </div>

      <ConfirmModal
        open={!!trocarPara}
        title="Descartar a foto nova?"
        message="Você escolheu uma foto ou mudou o enquadramento e ainda não publicou. Se trocar de lugar agora, essa mudança se perde."
        confirmLabel="Descartar e trocar de lugar"
        cancelLabel="Continuar aqui"
        variant="danger"
        onConfirm={() => {
          const destino = trocarPara;
          setTrocarPara(null);
          descartar();
          if (destino) setSel(destino);
        }}
        onCancel={() => setTrocarPara(null)}
      />
      <ConfirmModal
        open={confirmarOriginal}
        title="Voltar à foto original?"
        message={`O lugar "${lugar.pagina} · ${lugar.nome}" volta a mostrar a foto que veio com o site. A foto atual fica guardada em "Voltar atrás", caso queira usar de novo.`}
        confirmLabel="Voltar à original"
        cancelLabel="Cancelar"
        onConfirm={async () => {
          await executar(() => fotoSiteService.voltarOriginal(sel), "Pronto! O site voltou a mostrar a foto original.");
          setConfirmarOriginal(false);
        }}
        onCancel={() => setConfirmarOriginal(false)}
        textoCarregando="Salvando…"
      />
      <ConfirmModal
        open={!!usarAnterior}
        title="Usar esta foto de novo?"
        message="Ela volta a aparecer no site com o mesmo enquadramento de antes. A foto atual fica guardada em “Voltar atrás”."
        confirmLabel="Usar esta foto"
        cancelLabel="Cancelar"
        onConfirm={async () => {
          if (usarAnterior) await executar(() => fotoSiteService.usarAnterior(sel, usarAnterior.id), "Pronto! A foto anterior voltou ao site.");
          setUsarAnterior(null);
        }}
        onCancel={() => setUsarAnterior(null)}
        textoCarregando="Salvando…"
      />
      {aviso && <Toast message={aviso.texto} variant={aviso.tipo} onClose={() => setAviso(null)} />}
    </PaginaSecretaria>
  );
};

export default FotosSiteAdmin;
