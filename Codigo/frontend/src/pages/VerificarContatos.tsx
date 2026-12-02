import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import authService from "../services/authService";
import verificacaoService, { type StatusVerificacao, ErroVerificacao } from "../services/verificacaoService";
import PainelEntrada from "../components/layout/PainelEntrada";
import CampoCodigo from "../components/ui/CampoCodigo";
import CampoSenha from "../components/ui/CampoSenha";
import Icone from "../components/ui/Icone";
import "../style/Login.css";
import "../style/verificarContatos.css";
import logo from "../assets/logo_mark.png";

type Modo = "inicio" | "codigo" | "editar";

function relogio(seg: number) {
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Confirmar o e-mail com um código de 6 números (contas novas e quem já tinha conta).
 * O servidor bloqueia o resto do sistema até isso ser feito (só quando o envio de e-mail está funcionando).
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
  const [concluido, setConcluido] = useState(false);
  const campoCodigo = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  const pendente = status ? status.pendentes.length > 0 : false;

  const aplicarStatus = useCallback((s: StatusVerificacao, manterModo = false) => {
    setStatus(s);
    if (!s.pendentes.length || manterModo) return;
    setModo(s.email.codigo_enviado ? "codigo" : "inicio");
    setEspera(s.email.reenviar_em_seg || 0);
    setCodigo("");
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
  }, [modo]);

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
        verificacaoService
          .status()
          .then((s) => {
            setStatus(s);
            setEspera(s.email.reenviar_em_seg || 0);
          })
          .catch(() => {});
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
      const r = await verificacaoService.enviar("email");
      if (r.ja_verificado) {
        aplicarStatus(await verificacaoService.status());
        return;
      }
      setModo("codigo");
      setCodigo("");
      setEspera(r.reenviar_em_seg ?? 60);
      setAviso("Código enviado! Confira sua caixa de entrada.");
    });

  const confirmar = (valor = codigo) =>
    executar(async () => {
      if (valor.length !== 6) return;
      const s = await verificacaoService.confirmar("email", valor);
      setAviso("E-mail confirmado!");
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
      const s = await verificacaoService.trocarEmail(novoEmail.trim(), senha);
      atualizarUsuario({ email: s.email.endereco });
      setSenha("");
      aplicarStatus(s);
      setAviso("E-mail atualizado. Agora vamos confirmar.");
    });
  };

  const abrirEdicao = () => {
    setErro(null);
    setAviso("");
    setNovoEmail(status?.email.endereco ?? "");
    setModo("editar");
  };

  const destino = status?.email.endereco;

  // ------------------------------------------------------------------ partes da tela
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
  if (pendente && status) {
    if (modo === "editar") {
      corpo = (
        <form onSubmit={salvarEdicao} noValidate aria-label="Corrigir e-mail">
          <div className="login-field">
            <label htmlFor="vc-email">E-mail correto</label>
            <input id="vc-email" type="email" autoComplete="email" value={novoEmail} onChange={(e) => setNovoEmail(e.target.value)} disabled={ocupado} required autoFocus />
          </div>
          <div className="login-field">
            <label htmlFor="vc-senha">Sua senha</label>
            <CampoSenha id="vc-senha" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" disabled={ocupado} required aria-describedby="vc-senha-dica" />
            <span id="vc-senha-dica" className="vc-dica">O e-mail é o seu login, por isso pedimos a senha.</span>
          </div>
          {mensagens}
          <button type="submit" disabled={ocupado || !novoEmail.trim() || !senha} aria-busy={ocupado}>
            {ocupado ? <><span className="btn-spinner" aria-hidden />Salvando…</> : "Salvar e continuar"}
          </button>
          <div className="vc-links">
            <button type="button" className="login-link" onClick={() => aplicarStatus(status)} disabled={ocupado}>
              Voltar
            </button>
          </div>
        </form>
      );
    } else if (modo === "inicio") {
      corpo = (
        <div className="vc-passo">
          <p className="vc-texto">Vamos enviar um código de 6 números para o seu e-mail:</p>
          <div className="vc-destino">
            <span className="vc-destino__icone" aria-hidden>
              <Icone nome="arquivo" tamanho={18} />
            </span>
            <span className="vc-destino__valor">{destino}</span>
            <button type="button" className="vc-destino__corrigir" onClick={abrirEdicao} disabled={ocupado}>
              Corrigir
            </button>
          </div>
          {mensagens}
          <form onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            <button type="submit" disabled={ocupado || espera > 0} aria-busy={ocupado}>
              {ocupado ? <><span className="btn-spinner" aria-hidden />Enviando…</> : espera > 0 ? `Aguarde ${relogio(espera)}` : "Enviar código por e-mail"}
            </button>
          </form>
        </div>
      );
    } else {
      corpo = (
        <form onSubmit={(e) => { e.preventDefault(); confirmar(); }} noValidate aria-label="Digitar o código">
          <p className="vc-texto">
            Digite o código que enviamos para <strong className="vc-forte">{destino}</strong>.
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
              Vale por {status.validade_min} minutos. Se não estiver na caixa de entrada, confira o spam ou a aba Promoções.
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
              Corrigir e-mail
            </button>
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
              <p className="login-form__subtitle">Seu e-mail está confirmado.</p>
              <form onSubmit={(e) => { e.preventDefault(); continuar(); }}>
                <button type="submit" autoFocus>
                  Continuar
                </button>
              </form>
            </div>
          ) : (
            <>
              <h1>
                Confirme seu <span className="vc-sem-quebra">e-mail</span>
              </h1>
              <p className="login-form__subtitle">
                É rapidinho: enviamos um código de 6 números para confirmar que o e-mail é seu e manter sua conta protegida.
              </p>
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
    </div>
  );
};

export default VerificarContatos;
