import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import "../style/secretaria.css";
import "../style/gerenciamento.css";
import "../style/ministerios.css";
import Header from "../components/layout/Header";
import Footer from "../components/layout/Footer";
import Icone from "../components/ui/Icone";
import Toast from "../components/ui/Toast";
import ConfirmModal from "../components/ui/ConfirmModal";
import GavetaMinisterio, {
  formDoMinisterio,
  opcoesDe,
  validarForm,
  type FormMinisterio,
} from "../components/ministerios/GavetaMinisterio";
import ministerioService, { type MinisterioGestao, type PessoaResumo } from "../services/ministerioService";
import { recarregarEstruturas } from "../hooks/useEstruturaMinisterios";
import { useAuth } from "../hooks/useAuth";
import { useAcao } from "../hooks/useAcao";
import type { ErroApi } from "../utils/errorUtils";

const mensagemDe = (e: unknown, padrao: string) => (e as ErroApi)?.response?.data?.error || padrao;

/**
 * Ministérios: cada um define suas funções (colunas da escala, com vagas), as informações
 * pedidas ao escalar e a equipe. Admin vê e cria todos; líder edita só os que lidera.
 */
export default function Ministerios() {
  const { isAdmin } = useAuth();
  const [ministerios, setMinisterios] = useState<MinisterioGestao[]>([]);
  const [pessoas, setPessoas] = useState<PessoaResumo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [falhou, setFalhou] = useState(false);
  const [form, setForm] = useState<FormMinisterio | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [excluir, setExcluir] = useState<MinisterioGestao | null>(null);
  const [toast, setToast] = useState<{ msg: string; tipo: "success" | "error" | "info" } | null>(null);
  const salvar = useAcao();

  const carregar = useCallback(async () => {
    try {
      const [lista, gente] = await Promise.all([ministerioService.getGestao(), ministerioService.getPessoas()]);
      setMinisterios(lista);
      setPessoas(gente);
      setFalhou(false);
    } catch {
      setFalhou(true);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const abrir = (m: MinisterioGestao | null) => {
    setErroForm(null);
    setForm(formDoMinisterio(m, ministerios.length + 1));
  };

  const enviar = () =>
    salvar.executar(async () => {
      if (!form) return;
      const erro = validarForm(form);
      if (erro) {
        setErroForm(erro);
        document.querySelector(".gr-gaveta__corpo")?.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setErroForm(null);
      try {
        let id = form.id_ministerio;
        const descricao = form.descricao.trim();
        if (isAdmin) {
          const dados = {
            nome: form.nome.trim(),
            descricao,
            ativo: form.ativo,
            ordem: form.ordem,
            id_lideres: form.id_lideres,
            id_paralelismos: form.id_paralelismos,
          };
          if (id) await ministerioService.update(id, dados);
          else id = (await ministerioService.create(dados)).id_ministerio;
        } else if (id) {
          await ministerioService.update(id, { descricao });
        }
        if (!id) return;
        await ministerioService.salvarEstrutura(id, {
          funcoes: form.funcoes,
          campos: form.campos.map((c) => ({ ...c, opcoes: c.tipo === "lista" ? opcoesDe(c) : [] })),
        });
        await ministerioService.setParticipantes(id, form.equipe);
        await Promise.all([carregar(), recarregarEstruturas()]);
        setForm(null);
        setToast({ msg: form.id_ministerio ? "Ministério atualizado!" : "Ministério criado!", tipo: "success" });
      } catch (e) {
        // Ministério novo já criado e algo depois falhou: a lista atualiza e o painel segue aberto para corrigir
        if (!form.id_ministerio) await carregar();
        setErroForm(mensagemDe(e, "Não foi possível salvar. Tente de novo."));
        document.querySelector(".gr-gaveta__corpo")?.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

  const confirmarExclusao = async () => {
    if (!excluir) return;
    try {
      await ministerioService.delete(excluir.id_ministerio);
      setToast({ msg: "Ministério excluído.", tipo: "success" });
      await Promise.all([carregar(), recarregarEstruturas()]);
    } catch (e) {
      setToast({ msg: mensagemDe(e, "Erro ao excluir ministério"), tipo: "error" });
    }
    setExcluir(null);
  };

  const ativos = ministerios.filter((m) => m.ativo);
  const outros = form
    ? ministerios.filter((m) => m.ativo && m.id_ministerio !== form.id_ministerio).map((m) => ({ id: m.id_ministerio, nome: m.nome }))
    : [];

  return (
    <div className="sc-pagina gr mi page-with-fixed-header">
      <Header />
      <main id="main-content" tabIndex={-1}>
        <section className="sc-topo" aria-labelledby="mi-titulo">
          <div className="sc-topo__conteudo">
            <div className="sc-topo__texto">
              <p className="sc-topo__area">
                <Icone nome="igreja" tamanho={15} /> Na Casa
              </p>
              <h1 id="mi-titulo">Ministérios</h1>
              <p className="sc-topo__descricao">
                {isAdmin
                  ? "As áreas de serviço da Casa e como cada uma aparece na escala: funções, vagas e o que preencher ao escalar."
                  : "Os ministérios que você lidera: funções, vagas, informações da escala e equipe."}
              </p>
              {!carregando && (
                <ul className="sc-topo__numeros" aria-label="Resumo">
                  <li>
                    <strong>{ativos.length}</strong>
                    <span>{ativos.length === 1 ? "ministério ativo" : "ministérios ativos"}</span>
                  </li>
                  <li>
                    <strong>{ativos.reduce((s, m) => s + m.funcoes.length, 0)}</strong>
                    <span>funções</span>
                  </li>
                </ul>
              )}
            </div>
            {isAdmin && (
              <button type="button" className="sc-btn sc-btn--destaque" onClick={() => abrir(null)}>
                <span aria-hidden>+</span> Novo ministério
              </button>
            )}
          </div>
        </section>

        <div className="sc-corpo-fundo">
          <div className="gr-corpo">
            {carregando ? (
              <p className="gr-contagem" role="status">Carregando…</p>
            ) : falhou ? (
              <div className="gr-vazio" role="alert">
                <Icone nome="alerta" tamanho={28} />
                <p><strong>Não foi possível carregar os ministérios</strong></p>
                <button type="button" className="sc-btn sc-btn--contorno" onClick={() => { setCarregando(true); carregar(); }}>
                  Tentar de novo
                </button>
              </div>
            ) : ministerios.length === 0 ? (
              <div className="gr-vazio">
                <Icone nome="igreja" tamanho={28} />
                <p><strong>{isAdmin ? "Nenhum ministério ainda" : "Você ainda não lidera nenhum ministério"}</strong></p>
                <p>{isAdmin ? "Crie o primeiro no botão Novo ministério." : "Peça ao administrador para te colocar como líder."}</p>
              </div>
            ) : (
              <ul className="gr-ministerios" aria-label="Ministérios">
                {ministerios.map((m) => (
                  <CartaoMinisterio
                    key={m.id_ministerio}
                    m={m}
                    juntos={m.id_paralelismos.map((id) => ministerios.find((x) => x.id_ministerio === id)?.nome).filter((n): n is string => !!n)}
                    admin={isAdmin}
                    onEditar={() => abrir(m)}
                    onExcluir={() => setExcluir(m)}
                  />
                ))}
              </ul>
            )}
            {isAdmin && (
              <p className="gr-dica mi-rodape">
                Para dar a alguém o papel de líder, edite a pessoa em <Link to="/admin/usuarios">Gerenciamento</Link>.
              </p>
            )}
          </div>
        </div>
      </main>
      <Footer />

      {form && (
        <GavetaMinisterio
          form={form}
          setForm={setForm as React.Dispatch<React.SetStateAction<FormMinisterio>>}
          admin={isAdmin}
          pessoas={pessoas}
          outrosMinisterios={outros}
          erro={erroForm}
          onFechar={() => setForm(null)}
          onSalvar={enviar}
          salvando={salvar.executando}
        />
      )}

      <ConfirmModal
        open={!!excluir}
        title="Excluir ministério"
        message={
          excluir
            ? `Excluir "${excluir.nome}"? As funções, os campos e a equipe dele somem junto. Se ele já tiver escalas, prefira deixá-lo inativo.`
            : ""
        }
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={confirmarExclusao}
        textoCarregando="Excluindo…"
        onCancel={() => setExcluir(null)}
      />

      {toast && <Toast message={toast.msg} variant={toast.tipo} onClose={() => setToast(null)} />}
    </div>
  );
}

const iniciais = (nome: string) =>
  nome.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

function CartaoMinisterio({
  m,
  juntos,
  admin,
  onEditar,
  onExcluir,
}: {
  m: MinisterioGestao;
  juntos: string[];
  admin: boolean;
  onEditar: () => void;
  onExcluir: () => void;
}) {
  const MAX = 8;
  return (
    <li className={`gr-ministerio${m.ativo ? "" : " gr-ministerio--inativo"}`}>
      <div className="gr-ministerio__topo">
        <h2 className="gr-ministerio__nome">{m.nome}</h2>
        {!m.ativo && <span className="gr-selo gr-selo--cinza">Inativo</span>}
      </div>
      {m.descricao && <p className="gr-ministerio__desc">{m.descricao}</p>}

      <div className="gr-ministerio__info">
        <span className="gr-pessoa__rotulo">Funções na escala</span>
        {m.funcoes.length ? (
          <ul className="mi-tags" aria-label={`Funções de ${m.nome}`}>
            {m.funcoes.slice(0, MAX).map((f) => (
              <li key={f.chave || f.nome} className="mi-tag">
                {f.nome}
                {f.vagas != null && <span className="mi-tag__vagas" aria-label={`${f.vagas} ${f.vagas === 1 ? "vaga" : "vagas"}`}>{f.vagas}</span>}
              </li>
            ))}
            {m.funcoes.length > MAX && <li className="mi-tag mi-tag--mais">+{m.funcoes.length - MAX}</li>}
          </ul>
        ) : (
          <span className="gr-alerta-mini">
            <Icone nome="alerta" tamanho={14} /> Sem funções: uma coluna só na escala
          </span>
        )}
        {m.campos.length > 0 && (
          <p className="mi-campos-resumo">
            Ao escalar: {m.campos.map((c) => c.rotulo).join(", ")}
          </p>
        )}
      </div>

      <div className="mi-meta">
        <span>
          <Icone nome="equipe" tamanho={14} /> {m.equipe.length} {m.equipe.length === 1 ? "pessoa" : "pessoas"}
        </span>
        {m.lideres.length ? (
          <ul className="gr-lideres" aria-label="Líderes">
            {m.lideres.map((l) => (
              <li key={l.id_usuario} title={l.nome}>
                <span className="gr-avatar gr-avatar--mini" aria-hidden>{iniciais(l.nome)}</span>
                {l.nome.split(" ")[0]}
              </li>
            ))}
          </ul>
        ) : (
          admin && <span className="gr-alerta-mini"><Icone nome="alerta" tamanho={14} /> Sem líder</span>
        )}
      </div>
      {juntos.length > 0 && (
        <p className="gr-ministerio__juntos">
          <span className="gr-pessoa__rotulo">Pode servir junto com</span> {juntos.join(", ")}
        </p>
      )}

      <div className="gr-ministerio__acoes">
        <button type="button" className="sc-btn sc-btn--contorno" onClick={onEditar} aria-label={`Editar ${m.nome}`}>
          <Icone nome="editar" tamanho={15} /> Editar
        </button>
        {admin && (
          <button type="button" className="sc-btn sc-btn--perigo gr-so-icone" onClick={onExcluir} aria-label={`Excluir ${m.nome}`}>
            <Icone nome="lixeira" tamanho={16} />
          </button>
        )}
      </div>
    </li>
  );
}
