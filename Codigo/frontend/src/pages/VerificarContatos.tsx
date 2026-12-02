import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import authService from "../services/authService";
import verificacaoService, { type Canal, type StatusVerificacao, ErroVerificacao } from "../services/verificacaoService";
import PainelEntrada from "../components/layout/PainelEntrada";
import CampoCodigo from "../components/ui/CampoCodigo";
import CampoSenha from "../components/ui/CampoSenha";
import ConfirmModal from "../components/ui/ConfirmModal";
import Icone from "../components/ui/Icone";
import "../style/Login.css";
import "../style/verificarContatos.css";
import logo from "../assets/logo_mark.png";

type Modo = "inicio" | "codigo" | "editar";

const NOME: Record<Canal, string> = { email: "E-mail", whatsapp: "WhatsApp" };
const NO_TITULO: Record<Canal, string> = { email: "e-mail", whatsapp: "WhatsApp" };

function relogio(seg: number) {
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Confirmar e-mail e WhatsApp com um código de 6 números (contas novas e quem já tinha conta).
 * O servidor bloqueia o resto do sistema até isso ser feito (só nos canais que estão funcionando).
 */
const VerificarContatos: React.FC = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, precisaTrocarSenha, atualizarUsuario, logout } = useAuth();

  const [status, setStatus] = useState<StatusVerificacao | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [modo, setModo] = useState<Modo>("inicio");
  const [codigo, setCodigo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<{ texto: string; codigo?: string } | null>(null);
  const [aviso, setAviso] = useState("");
  const [espera, setEspera] = useState(0);
  const [novoEmail, setNovoEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [novoTelefone, setNovoTelefone] = useState("");
  const [confirmarDispensa, setConfirmarDispensa] = useState(false);
  const [concluido, setConcluido] = useState(false);
  const campoCodigo = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  const canal: Canal | null = status?.pendentes[0] ?? null;
  const disponiveis = status ? (["email", "whatsapp"] as Canal[]).filter((c) => status[c].disponivel) : [];

  const aplicarStatus = useCallback((s: StatusVerificacao, manterModo = false) => {
    setStatus(s);
    const proximo = s.pendentes[0];
    if (!proximo) return;
    if (!manterModo) {
      const info = s[proximo];
      const semNumero = proximo === "whatsapp" && !s.whatsapp.telefone;
      setModo(semNumero ? "editar" : info.codigo_enviado ? "codigo" : "inicio");
      setEspera(info.reenviar_em_seg || 0);
      setCodigo("");
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || precisaTrocarSenha) return;
    verificacaoService
      .status()
      .then((s) => aplicarStatus(s))
      .catch((e) => setErroCarga(e instanceof Error ? e.message : "Não foi possível carregar seus contatos."));
  }, [isAuthenticated, precisaTrocarSenha, aplicarStatus]);

  // Nada para confirmar: marca e segue
  useEffect(() => {
    if (status && status.pendentes.length === 0 && !concluido) {
      atualizarUsuario({ verificar_contatos: false });
      setConcluido(true);
    }
  }, [status, concluido, atualizarUsuario]);

  // Contagem para poder reenviar
  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  // Foco no lugar certo a cada passo (teclado e leitor de tela)
  useEffect(() => {
    if (modo === "codigo") setTimeout(() => campoCodigo.current?.focus(), 50);
  }, [modo, canal]);

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (precisaTrocarSenha) return <Navigate to="/criar-senha" replace />;

  const primeiroNome = user?.nome?.split(" ")[0];

  const continuar = () => {
    const retorno = authService.consumirRetorno();
    navigate(retorno ?? (user?.tipo === "administrador" ? "/portal/admin" : "/portal/usuario"), { replace: true });
  };

  const executar = async (acao: () => Promise<void>) => {
    setOcupado(true);
    setErro(null);
    setAviso("");
    try {
      await acao();
    } catch (e) {
      const err = e instanceof ErroVerificacao ? e : new ErroVerificacao(e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");
      setErro({ texto: err.message, codigo: err.codigo });
      if (err.codigo === "AGUARDE" || err.codigo === "CODIGO_EXPIRADO") {
        verificacaoService.status().then((s) => {
          setStatus(s);
          if (canal) setEspera(s[canal].reenviar_em_seg || 0);
        }).catch(() => {});
      }
      if (err.codigo === "CODIGO_INCORRETO") {
        setCodigo("");
        setTimeout(() => campoCodigo.current?.focus(), 30);
      }
    } finally {
      setOcupado(false);
    }
  };

  const enviar = () =>
    executar(async () => {
      if (!canal) return;
      const r = await verificacaoService.enviar(canal);
      if (r.ja_verificado) {
        aplicarStatus(await verificacaoService.status());
        return;
      }
      setModo("codigo");
      setCodigo("");
      setEspera(r.reenviar_em_seg ?? 60);
      setAviso(canal === "email" ? "Código enviado! Confira sua caixa de entrada." : "Código enviado! Confira suas mensagens no WhatsApp.");
    });

  const confirmar = (valor = codigo) =>
    executar(async () => {
      if (!canal || valor.length !== 6) return;
      const s = await verificacaoService.confirmar(canal, valor);
      setAviso(`${NOME[canal]} confirmado!`);
      if (s.pendentes.length === 0) {
        atualizarUsuario({ verificar_contatos: false });
        setStatus(s);
        setConcluido(true);
        setTimeout(() => titulo.current?.focus(), 50);
      } else {
        aplicarStatus(s);
      }
    });

  const salvarEdicao = (e: React.FormEvent) => {
    e.preventDefault();
    executar(async () => {
      if (!canal) return;
      const s =
        canal === "email"
          ? await verificacaoService.trocarEmail(novoEmail.trim(), senha)
          : await verificacaoService.trocarTelefone(novoTelefone.trim());
      if (canal === "email") atualizarUsuario({ email: s.email.endereco });
      setSenha("");
      aplicarStatus(s);
      setAviso(canal === "email" ? "E-mail atualizado. Agora vamos confirmar." : "Número atualizado. Agora vamos confirmar.");
    });
  };

  const abrirEdicao = () => {
    setErro(null);
    setAviso("");
    if (canal === "email") setNovoEmail(status?.email.endereco ?? "");
    else setNovoTelefone(status?.whatsapp.telefone?.replace(/\D/g, "") ?? "");
    setModo("editar");
  };

  const dispensar = async () => {
    await executar(async () => {
      const s = await verificacaoService.dispensarWhatsApp();
      setConfirmarDispensa(false);
      if (s.pendentes.length === 0) {
        atualizarUsuario({ verificar_contatos: false });
        setStatus(s);
        setConcluido(true);
      } else aplicarStatus(s);
    });
    setConfirmarDispensa(false);
  };

  const destino = canal === "email" ? status?.email.endereco : status?.whatsapp.telefone;

  // ------------------------------------------------------------------ partes da tela
  const etapas = disponiveis.length > 1 && (
    <ol className="vc-etapas" aria-label="Etapas">
      {disponiveis.map((c, i) => {
        const feito = status![c].verificado || (c === "whatsapp" && status!.whatsapp.dispensado);
        const atual = c === canal;
        return (
          <li key={c} className={`vc-etapa${feito ? " vc-etapa--feita" : ""}${atual ? " vc-etapa--atual" : ""}`} aria-current={atual ? "step" : undefined}>
            <span className="vc-etapa__marca" aria-hidden>
              {feito ? <Icone nome="check" tamanho={14} /> : i + 1}
            </span>
            <span className="vc-etapa__nome">
              {NOME[c]}
              <span className="sr-only">{feito ? " (confirmado)" : atual ? " (agora)" : " (depois)"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );

  const mensagens = (
    <>
      {erro && (
        <div className="error-message" role="alert">
          {erro.texto}
        </div>
      )}
      {!erro && aviso && (
        <div className="login-aviso vc-aviso" role="status">
          <Icone nome="check" tamanho={16} /> {aviso}
        </div>
      )}
    </>
  );

  const reenviar = (
    <p className="vc-reenviar">
      {espera > 0 ? (
        <span>
          Não chegou? Você pode pedir outro em <strong>{relogio(espera)}</strong>.
        </span>
      ) : (
        <>
          Não chegou?{" "}
          <button type="button" className="login-link" onClick={enviar} disabled={ocupado}>
            Enviar outro código
          </button>
        </>
      )}
    </p>
  );

  let corpo: React.ReactNode = null;
  if (canal && status) {
    const icone = canal === "email" ? "arquivo" : "celular";
    if (modo === "editar") {
      corpo = (
        <form onSubmit={salvarEdicao} noValidate aria-label={canal === "email" ? "Corrigir e-mail" : "Informar WhatsApp"}>
          {canal === "email" ? (
            <>
              <div className="login-field">
                <label htmlFor="vc-email">E-mail correto</label>
                <input id="vc-email" type="email" autoComplete="email" value={novoEmail} onChange={(e) => setNovoEmail(e.target.value)} disabled={ocupado} required autoFocus />
              </div>
              <div className="login-field">
                <label htmlFor="vc-senha">Sua senha</label>
                <CampoSenha id="vc-senha" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" disabled={ocupado} required aria-describedby="vc-senha-dica" />
                <span id="vc-senha-dica" className="vc-dica">O e-mail é o seu login, por isso pedimos a senha.</span>
              </div>
            </>
          ) : (
            <div className="login-field">
              <label htmlFor="vc-telefone">Seu WhatsApp com DDD</label>
              <input
                id="vc-telefone"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="Ex.: 31999990000"
                value={novoTelefone}
                onChange={(e) => setNovoTelefone(e.target.value)}
                disabled={ocupado}
                required
                autoFocus
                aria-describedby="vc-telefone-dica"
              />
              <span id="vc-telefone-dica" className="vc-dica">Só números, com DDD. Vamos mandar o código para esse número.</span>
            </div>
          )}
          {mensagens}
          <button type="submit" disabled={ocupado || (canal === "email" ? !novoEmail.trim() || !senha : novoTelefone.replace(/\D/g, "").length < 10)} aria-busy={ocupado}>
            {ocupado ? <><span className="btn-spinner" aria-hidden />Salvando…</> : "Salvar e continuar"}
          </button>
          <div className="vc-links">
            {(canal === "email" || status.whatsapp.telefone) && (
              <button type="button" className="login-link" onClick={() => aplicarStatus(status)} disabled={ocupado}>
                Voltar
              </button>
            )}
            {canal === "whatsapp" && (
              <button type="button" className="login-link" onClick={() => setConfirmarDispensa(true)} disabled={ocupado}>
                Não uso WhatsApp
              </button>
            )}
          </div>
        </form>
      );
    } else if (modo === "inicio") {
      corpo = (
        <div className="vc-passo">
          <p className="vc-texto">{canal === "email" ? "Vamos enviar um código de 6 números para o seu e-mail:" : "Vamos enviar um código de 6 números pelo WhatsApp para:"}</p>
          <div className="vc-destino">
            <span className="vc-destino__icone" aria-hidden>
              <Icone nome={icone} tamanho={18} />
            </span>
            <span className="vc-destino__valor">{destino}</span>
            <button type="button" className="vc-destino__corrigir" onClick={abrirEdicao} disabled={ocupado}>
              Corrigir
            </button>
          </div>
          {mensagens}
          <form onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            <button type="submit" disabled={ocupado || espera > 0} aria-busy={ocupado}>
              {ocupado ? (
                <><span className="btn-spinner" aria-hidden />Enviando…</>
              ) : espera > 0 ? (
                `Aguarde ${relogio(espera)}`
              ) : canal === "email" ? (
                "Enviar código por e-mail"
              ) : (
                "Enviar código pelo WhatsApp"
              )}
            </button>
          </form>
          {canal === "whatsapp" && (
            <div className="vc-links">
              <button type="button" className="login-link" onClick={() => setConfirmarDispensa(true)} disabled={ocupado}>
                Não uso WhatsApp
              </button>
            </div>
          )}
        </div>
      );
    } else {
      corpo = (
        <form onSubmit={(e) => { e.preventDefault(); confirmar(); }} noValidate aria-label="Digitar o código">
          <p className="vc-texto">
            Digite o código que enviamos {canal === "email" ? "para" : "pelo WhatsApp para"} <strong className="vc-forte">{destino}</strong>.
          </p>
          <div className="login-field">
            <label htmlFor="vc-codigo">Código de 6 números</label>
            <CampoCodigo
              ref={campoCodigo}
              id="vc-codigo"
              valor={codigo}
              onChange={(v) => {
                setCodigo(v);
                if (erro) setErro(null);
              }}
              onCompleto={(v) => confirmar(v)}
              disabled={ocupado}
              invalido={erro?.codigo === "CODIGO_INCORRETO"}
              descricaoId="vc-codigo-dica"
            />
            <span id="vc-codigo-dica" className="vc-dica">
              Vale por {status.validade_min} minutos.{" "}
              {canal === "email" ? "Se não estiver na caixa de entrada, confira o spam ou a aba Promoções." : "Ele chega numa conversa da Casa dos Discípulos."}
            </span>
          </div>
          {mensagens}
          {erro?.codigo === "CODIGO_EXPIRADO" && espera === 0 ? (
            <button type="button" className="vc-botao" onClick={enviar} disabled={ocupado}>
              Enviar um código novo
            </button>
          ) : (
            <button type="submit" disabled={ocupado || codigo.length !== 6} aria-busy={ocupado}>
              {ocupado ? <><span className="btn-spinner" aria-hidden />Conferindo…</> : "Confirmar"}
            </button>
          )}
          {reenviar}
          <div className="vc-links">
            <button type="button" className="login-link" onClick={abrirEdicao} disabled={ocupado}>
              {canal === "email" ? "Corrigir e-mail" : "Corrigir número"}
            </button>
            {canal === "whatsapp" && (
              <button type="button" className="login-link" onClick={() => setConfirmarDispensa(true)} disabled={ocupado}>
                Não uso WhatsApp
              </button>
            )}
          </div>
        </form>
      );
    }
  }

  return (
    <div className="login-container">
      <PainelEntrada />
      <div className="login-lado">
        <Link to="/" className="login-logo" aria-label="Ir para a página inicial">
          <img src={logo} alt="Casa dos Discípulos" />
        </Link>

        <main id="main-content" className="login-form vc" tabIndex={-1}>
          {concluido ? (
            <div className="vc-fim">
              <span className="vc-fim__icone" aria-hidden>
                <Icone nome="check" tamanho={34} />
              </span>
              <h1 ref={titulo} tabIndex={-1}>
                Tudo certo{primeiroNome ? `, ${primeiroNome}` : ""}!
              </h1>
              <p className="login-form__subtitle">
                {status?.whatsapp.dispensado && !status.whatsapp.verificado
                  ? "Seu e-mail está confirmado. Se um dia usar WhatsApp, é só cadastrar o número no seu perfil."
                  : "Seus contatos estão confirmados. Os avisos da Casa vão chegar certinho até você."}
              </p>
              <form onSubmit={(e) => { e.preventDefault(); continuar(); }}>
                <button type="submit" autoFocus>
                  Continuar
                </button>
              </form>
            </div>
          ) : (
            <>
              <h1>
                {canal ? (
                  <>
                    Confirme seu <span className="vc-sem-quebra">{NO_TITULO[canal]}</span>
                  </>
                ) : (
                  "Confirme seus contatos"
                )}
              </h1>
              <p className="login-form__subtitle">
                {disponiveis.length > 1
                  ? "É rapidinho: um código para o seu e-mail e outro para o seu WhatsApp. Assim os avisos da Casa chegam até você e sua conta fica mais protegida."
                  : "É rapidinho: enviamos um código de 6 números para confirmar que o contato é seu e manter sua conta protegida."}
              </p>
              {etapas}
              {erroCarga ? (
                <div className="error-message" role="alert">
                  {erroCarga}
                </div>
              ) : !status ? (
                <p className="vc-carregando" role="status">
                  <span className="btn-spinner" aria-hidden /> Carregando…
                </p>
              ) : (
                corpo
              )}
            </>
          )}
        </main>

        {!concluido && (
          <button
            type="button"
            className="login-back login-back--botao"
            onClick={() => {
              logout();
              navigate("/login", { replace: true });
            }}
          >
            Sair
          </button>
        )}
      </div>

      <ConfirmModal
        open={confirmarDispensa}
        title="Continuar sem WhatsApp?"
        message="Você não vai receber os avisos da escala e da Casa pelo WhatsApp, só pelo sistema e pelo e-mail. A secretaria fica sabendo e pode pedir o número de novo depois. Se tiver WhatsApp, prefira confirmar o número."
        confirmLabel="Continuar sem WhatsApp"
        cancelLabel="Voltar e confirmar"
        onConfirm={dispensar}
        onCancel={() => setConfirmarDispensa(false)}
        textoCarregando="Salvando…"
      />
    </div>
  );
};

export default VerificarContatos;
