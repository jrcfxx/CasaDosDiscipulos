import React, { useCallback, useEffect, useMemo, useState } from "react";
import FocusTrap from "../ui/FocusTrap";
import escalaService, {
  type AvisosPendentes,
  type ResumoPublicacao,
} from "../../services/escalaService";
import { getErrorMessage } from "../../utils/errorUtils";
import "./ModalEscalaDialog.css";
import "../../style/escalaPublicacao.css";

interface Props {
  /** Período que está na tela (AAAA-MM-DD) */
  inicio: string;
  fim: string;
  /** Ministérios que a pessoa pode publicar (admin: todos; líder: os que lidera) */
  ministerios: { id: number; nome: string }[];
  /** Muda quando a escala é recarregada: a barra se atualiza junto */
  versao: number;
  /** Depois de publicar ou enviar avisos: recarrega a escala */
  onMudou: () => void;
  onAviso: (msg: string, tipo?: "info" | "success" | "error") => void;
}

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
function dataCurta(iso: string) {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const hh = d.getHours();
  const mi = d.getMinutes();
  return `${DIAS[d.getDay()]}, ${dd}/${mm} · ${hh}h${mi ? String(mi).padStart(2, "0") : ""}`;
}
const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

/**
 * Faixa fixa acima da planilha: o que ainda é rascunho e quais avisos estão esperando para sair.
 * Dois passos claros: "Publicar" (torna oficial) e "Enviar avisos" (avisa as pessoas das mudanças).
 */
const EscalaPublicacao: React.FC<Props> = ({ inicio, fim, ministerios, versao, onMudou, onAviso }) => {
  const [rascunho, setRascunho] = useState<ResumoPublicacao | null>(null);
  const [avisos, setAvisos] = useState<AvisosPendentes | null>(null);
  const [aberto, setAberto] = useState<"publicar" | "avisos" | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [r, a] = await Promise.all([
        escalaService.resumoPublicacao({ inicio, fim }),
        escalaService.getAvisosPendentes(),
      ]);
      setRascunho(r);
      setAvisos(a);
    } catch {
      /* a barra some se não conseguir carregar; a escala continua funcionando */
    }
  }, [inicio, fim]);

  useEffect(() => {
    carregar();
  }, [carregar, versao]);

  const temRascunho = (rascunho?.totalAreas ?? 0) > 0;
  const temAvisos = (avisos?.totalMudancas ?? 0) > 0;

  return (
    <>
      <section className="ep-barra" aria-label="Publicação da escala">
        <div className="ep-barra__item">
          {temRascunho ? (
            <>
              <span className="ep-barra__selo ep-barra__selo--rascunho">Rascunho</span>
              <p>
                <strong>{plural(rascunho!.totalEventos, "evento", "eventos")}</strong> ainda não{" "}
                {rascunho!.totalEventos === 1 ? "foi publicado" : "foram publicados"}. Só a liderança vê, e ninguém foi
                avisado. Pode mexer à vontade.
              </p>
              <button type="button" className="esc-btn esc-btn--primario" onClick={() => setAberto("publicar")}>
                Publicar…
              </button>
            </>
          ) : (
            <>
              <span className="ep-barra__selo ep-barra__selo--ok">Tudo publicado</span>
              <p>Nada em rascunho neste período. O que você criar de novo começa como rascunho.</p>
            </>
          )}
        </div>
        {temAvisos && (
          <div className="ep-barra__item ep-barra__item--avisos">
            <span className="ep-barra__selo ep-barra__selo--aviso">Avisos em espera</span>
            <p>
              <strong>{plural(avisos!.totalMudancas, "mudança", "mudanças")}</strong> em{" "}
              {plural(avisos!.totalPessoas, "pessoa", "pessoas")} {avisos!.totalPessoas === 1 ? "espera" : "esperam"} para
              ser avisadas.
            </p>
            <button type="button" className="esc-btn" onClick={() => setAberto("avisos")}>
              Revisar e enviar…
            </button>
          </div>
        )}
      </section>

      {aberto === "publicar" && (
        <ModalPublicar
          inicio={inicio}
          fim={fim}
          ministerios={ministerios}
          onFechar={() => setAberto(null)}
          onPublicado={(msg) => {
            setAberto(null);
            onAviso(msg, "success");
            onMudou();
          }}
          onErro={(msg) => onAviso(msg, "error")}
        />
      )}
      {aberto === "avisos" && avisos && (
        <ModalAvisos
          avisos={avisos}
          onFechar={() => setAberto(null)}
          onEnviado={(msg) => {
            setAberto(null);
            onAviso(msg, "success");
            onMudou();
          }}
          onErro={(msg) => onAviso(msg, "error")}
        />
      )}
    </>
  );
};

/* ---------------------------------------------------------------- Publicar */

const ModalPublicar: React.FC<{
  inicio: string;
  fim: string;
  ministerios: { id: number; nome: string }[];
  onFechar: () => void;
  onPublicado: (msg: string) => void;
  onErro: (msg: string) => void;
}> = ({ inicio, fim, ministerios, onFechar, onPublicado, onErro }) => {
  const [escolhidos, setEscolhidos] = useState<Set<number>>(() => new Set(ministerios.map((m) => m.id)));
  const [desmarcados, setDesmarcados] = useState<Set<number>>(() => new Set());
  const [resumo, setResumo] = useState<ResumoPublicacao | null>(null);
  const [publicando, setPublicando] = useState(false);

  const idsMin = useMemo(() => [...escolhidos].sort((a, b) => a - b), [escolhidos]);

  useEffect(() => {
    let vivo = true;
    setResumo(null);
    if (!idsMin.length) {
      setResumo({ totalEventos: 0, totalAreas: 0, totalPessoas: 0, semWhatsApp: 0, whatsAppConectado: true, eventosSemNinguem: 0, areasVazias: 0, eventos: [] });
      return;
    }
    escalaService
      .resumoPublicacao({ inicio, fim, ids_ministerios: idsMin })
      .then((r) => vivo && setResumo(r))
      .catch((e) => vivo && onErro(getErrorMessage(e, "Não foi possível montar o resumo.")));
    return () => {
      vivo = false;
    };
  }, [inicio, fim, idsMin, onErro]);

  const eventosAtivos = (resumo?.eventos || []).filter((e) => !desmarcados.has(e.id));
  const pessoasAvisadas = useMemo(() => {
    // O resumo já conta as pessoas de tudo; ao desmarcar eventos usamos a soma como limite superior
    return resumo ? (eventosAtivos.length === resumo.eventos.length ? resumo.totalPessoas : null) : null;
  }, [resumo, eventosAtivos.length]);

  const alternarMin = (id: number) =>
    setEscolhidos((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const alternarEv = (id: number) =>
    setDesmarcados((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const publicar = async () => {
    if (!eventosAtivos.length) return;
    setPublicando(true);
    try {
      const r = await escalaService.publicarEscala({
        ids_eventos: eventosAtivos.map((e) => e.id),
        ids_ministerios: idsMin,
      });
      onPublicado(
        `Escala publicada: ${plural(r.eventos, "evento", "eventos")}${r.pessoas ? `, ${plural(r.pessoas, "pessoa avisada", "pessoas avisadas")}` : ""}.`
      );
    } catch (e) {
      onErro(getErrorMessage(e, "Não foi possível publicar."));
      setPublicando(false);
    }
  };

  return (
    <FocusTrap focusTrapOptions={{ allowOutsideClick: true, escapeDeactivates: false, returnFocusOnDeactivate: true }}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        className="escala-dialog-overlay"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ep-publicar-titulo"
        onKeyDown={(e) => e.key === "Escape" && !publicando && onFechar()}
        onClick={() => !publicando && onFechar()}
      >
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
        <div className="escala-dialog ep-dialogo" onClick={(e) => e.stopPropagation()}>
          <h3 id="ep-publicar-titulo" className="escala-dialog-title">
            Publicar a escala
          </h3>
          <p className="ep-ajuda">
            Confira o que vai ao ar. Quem foi escalado recebe <strong>uma mensagem só</strong>, com todas as datas dele.
          </p>

          {ministerios.length > 1 && (
            <fieldset className="ep-grupo">
              <legend>Ministérios</legend>
              <div className="ep-chips">
                {ministerios.map((m) => (
                  <label key={m.id} className={`ep-chip${escolhidos.has(m.id) ? " ativo" : ""}`}>
                    <input type="checkbox" checked={escolhidos.has(m.id)} onChange={() => alternarMin(m.id)} />
                    {m.nome}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {!resumo ? (
            <p className="ep-ajuda">Conferindo…</p>
          ) : resumo.totalEventos === 0 ? (
            <p className="ep-vazio">Nada em rascunho para publicar neste período e nestes ministérios.</p>
          ) : (
            <>
              <ul className="ep-eventos" aria-label="Eventos que serão publicados">
                {resumo.eventos.map((e) => (
                  <li key={e.id} className={desmarcados.has(e.id) ? "off" : ""}>
                    <label>
                      <input type="checkbox" checked={!desmarcados.has(e.id)} onChange={() => alternarEv(e.id)} />
                      <span className="ep-eventos__quando">{dataCurta(e.data_hora)}</span>
                      <span className="ep-eventos__nome">{e.titulo}</span>
                    </label>
                    <span className="ep-eventos__detalhe">
                      {e.areas.map((a) => a.nome).join(", ")} ·{" "}
                      {e.totalPessoas === 0 ? <em className="ep-alerta-texto">ninguém escalado</em> : plural(e.totalPessoas, "pessoa", "pessoas")}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="ep-conferencia" role="status">
                <p>
                  <strong>{plural(eventosAtivos.length, "evento", "eventos")}</strong> serão publicados
                  {pessoasAvisadas !== null && (
                    <>
                      {" "}
                      e <strong>{plural(pessoasAvisadas, "pessoa", "pessoas")}</strong> avisadas
                    </>
                  )}
                  .
                </p>
                {resumo.eventosSemNinguem > 0 && (
                  <p className="ep-alerta">
                    ⚠ {plural(resumo.eventosSemNinguem, "evento está", "eventos estão")} sem ninguém escalado.
                  </p>
                )}
                {resumo.areasVazias > 0 && (
                  <p className="ep-alerta">⚠ {plural(resumo.areasVazias, "ministério está", "ministérios estão")} sem ninguém em algum evento.</p>
                )}
                {resumo.semWhatsApp > 0 && (
                  <p className="ep-info">
                    {plural(resumo.semWhatsApp, "pessoa não tem", "pessoas não têm")} WhatsApp confirmado: {resumo.semWhatsApp === 1 ? "verá" : "verão"}{" "}
                    a escala no sistema, sem mensagem.
                  </p>
                )}
                {!resumo.whatsAppConectado && (
                  <p className="ep-info">O WhatsApp da Casa está desconectado agora: as mensagens não serão enviadas.</p>
                )}
              </div>
            </>
          )}

          <div className="escala-dialog-actions">
            <button type="button" className="escala-dialog-btn escala-dialog-btn-secondary" onClick={onFechar} disabled={publicando}>
              Voltar
            </button>
            <button
              type="button"
              className="escala-dialog-btn escala-dialog-btn-primary"
              onClick={publicar}
              disabled={publicando || !eventosAtivos.length}
              aria-busy={publicando}
            >
              {publicando ? "Publicando…" : "Publicar e avisar"}
            </button>
          </div>
        </div>
      </div>
    </FocusTrap>
  );
};

/* ---------------------------------------------------------------- Avisos em espera */

const ROTULO_TIPO: Record<string, string> = {
  nova: "escalado(a)",
  alterada: "participação mudou",
  removida: "saiu da escala",
};

const ModalAvisos: React.FC<{
  avisos: AvisosPendentes;
  onFechar: () => void;
  onEnviado: (msg: string) => void;
  onErro: (msg: string) => void;
}> = ({ avisos, onFechar, onEnviado, onErro }) => {
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    setEnviando(true);
    try {
      const r = await escalaService.enviarAvisosPendentes();
      onEnviado(
        `Avisos enviados: ${plural(r.pessoas, "pessoa", "pessoas")}${r.whatsapp ? `, ${plural(r.whatsapp, "mensagem de WhatsApp", "mensagens de WhatsApp")}` : ""}.`
      );
    } catch (e) {
      onErro(getErrorMessage(e, "Não foi possível enviar os avisos."));
      setEnviando(false);
    }
  };

  return (
    <FocusTrap focusTrapOptions={{ allowOutsideClick: true, escapeDeactivates: false, returnFocusOnDeactivate: true }}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        className="escala-dialog-overlay"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ep-avisos-titulo"
        onKeyDown={(e) => e.key === "Escape" && !enviando && onFechar()}
        onClick={() => !enviando && onFechar()}
      >
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
        <div className="escala-dialog ep-dialogo" onClick={(e) => e.stopPropagation()}>
          <h3 id="ep-avisos-titulo" className="escala-dialog-title">
            Avisos em espera
          </h3>
          <p className="ep-ajuda">
            Estas mudanças já valem na escala, mas ninguém foi avisado. Cada pessoa recebe <strong>uma mensagem só</strong>{" "}
            com tudo o que mudou para ela.
          </p>
          <ul className="ep-pessoas">
            {avisos.pessoas.map((p) => (
              <li key={p.id_usuario}>
                <div className="ep-pessoas__nome">
                  {p.nome}
                  {!p.recebeWhatsApp && <span className="ep-pessoas__sem"> · sem WhatsApp confirmado</span>}
                </div>
                <ul>
                  {p.itens.map((i) => (
                    <li key={`${i.id_evento}-${i.tipo}`}>
                      <span className={`ep-tag ep-tag--${i.tipo}`}>{ROTULO_TIPO[i.tipo] || i.tipo}</span> {dataCurta(i.data_hora)} ·{" "}
                      {i.titulo}
                      {i.funcoes.length > 0 && <span className="ep-pessoas__funcao"> ({i.funcoes.map((f) => f.area).join(", ")})</span>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {!avisos.whatsAppConectado && (
            <p className="ep-info">O WhatsApp da Casa está desconectado agora: só o sino do sistema será avisado.</p>
          )}
          <div className="escala-dialog-actions">
            <button type="button" className="escala-dialog-btn escala-dialog-btn-secondary" onClick={onFechar} disabled={enviando}>
              Voltar
            </button>
            <button type="button" className="escala-dialog-btn escala-dialog-btn-primary" onClick={enviar} disabled={enviando} aria-busy={enviando}>
              {enviando ? "Enviando…" : `Enviar avisos (${plural(avisos.totalPessoas, "pessoa", "pessoas")})`}
            </button>
          </div>
        </div>
      </div>
    </FocusTrap>
  );
};

export default EscalaPublicacao;
