import React, { useEffect, useMemo, useRef } from "react";
import type { EventoUnificado, VisualizacaoMes } from "../../services/escalaService";
import { faixaHorario, plural, rotuloStatus, toIsoDate, somarDias, deIso } from "../../utils/escalaDatas";
import { funcaoDe } from "../../utils/funcaoEscala";
import { resumoAreas } from "./EscalaAgenda";
import Icone from "../ui/Icone";
import "../../style/escalaCalendario.css";

const SEMANA = [
  ["Dom", "domingo"],
  ["Seg", "segunda-feira"],
  ["Ter", "terça-feira"],
  ["Qua", "quarta-feira"],
  ["Qui", "quinta-feira"],
  ["Sex", "sexta-feira"],
  ["Sáb", "sábado"],
] as const;

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** Quantas etiquetas de evento cabem num dia antes do "+N" */
const MAX_ETIQUETAS = 2;

/** Função da pessoa logada no evento (ou null se ela não serve nele) */
function minhaFuncao(ev: EventoUnificado, idUsuario?: number): string | null {
  if (!idUsuario) return null;
  for (const s of Object.values(ev.instrumentos || {})) {
    const m = s.membros.find((x) => x.usuario.id === idUsuario);
    if (m) return funcaoDe(m.detalhes, s.areaNome) || (s.tipo !== "_geral" ? s.nome : s.areaNome);
  }
  return null;
}

function tituloDia(data: string) {
  const d = deIso(data);
  const t = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

interface Props {
  visao: VisualizacaoMes;
  podeEditar: boolean;
  idUsuario?: number;
  diaSelecionado: string;
  onSelecionarDia: (data: string) => void;
  onAbrirEvento: (id: number) => void;
  /** Só administração: criar evento já na data escolhida */
  onNovoEvento?: (data: string) => void;
}

/**
 * Calendário do mês: grade de domingo a sábado com os cultos de cada dia e, ao lado (embaixo no
 * celular), o painel do dia escolhido com a equipe de cada culto.
 * Teclado: setas andam entre os dias (←/→ um dia, ↑/↓ uma semana), Home/End vão ao início/fim da semana.
 */
const EscalaCalendario: React.FC<Props> = ({
  visao,
  podeEditar,
  idUsuario,
  diaSelecionado,
  onSelecionarDia,
  onAbrirEvento,
  onNovoEvento,
}) => {
  const hoje = toIsoDate(new Date());
  const grade = useRef<HTMLDivElement>(null);
  const focarAoMudar = useRef(false);

  const porData = useMemo(() => new Map(visao.dias.map((d) => [d.data, d])), [visao]);
  const primeiro = visao.dias[0]?.data;
  const ultimo = visao.dias[visao.dias.length - 1]?.data;

  // Semanas completas (domingo a sábado), com os dias de fora do mês vazios
  const semanas = useMemo(() => {
    if (!primeiro || !ultimo) return [] as (string | null)[][];
    const inicio = somarDias(primeiro, -deIso(primeiro).getDay());
    const linhas: (string | null)[][] = [];
    for (let s = 0; ; s++) {
      const linha = Array.from({ length: 7 }, (_, i) => {
        const d = somarDias(inicio, s * 7 + i);
        return d >= primeiro && d <= ultimo ? d : null;
      });
      if (linha.every((d) => d === null)) break;
      linhas.push(linha);
    }
    return linhas;
  }, [primeiro, ultimo]);

  // Depois de navegar com as setas, o foco acompanha o dia escolhido
  useEffect(() => {
    if (!focarAoMudar.current) return;
    focarAoMudar.current = false;
    grade.current?.querySelector<HTMLButtonElement>(`[data-dia="${diaSelecionado}"]`)?.focus();
  }, [diaSelecionado]);

  const teclas = (e: React.KeyboardEvent, data: string) => {
    const passos: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let alvo: string | null = null;
    if (e.key in passos) alvo = somarDias(data, passos[e.key]);
    else if (e.key === "Home") alvo = somarDias(data, -deIso(data).getDay());
    else if (e.key === "End") alvo = somarDias(data, 6 - deIso(data).getDay());
    if (!alvo || !primeiro || !ultimo) return;
    e.preventDefault();
    if (alvo < primeiro) alvo = primeiro;
    if (alvo > ultimo) alvo = ultimo;
    focarAoMudar.current = true;
    onSelecionarDia(alvo);
  };

  const dia = porData.get(diaSelecionado);
  const eventosDoDia = dia?.eventos || [];

  return (
    <div className="cal">
      <div className="cal-grade" ref={grade} role="grid" aria-label={`Calendário de ${MESES[visao.mes - 1]} de ${visao.ano}`}>
        <div className="cal-linha cal-linha--cabecalho" role="row">
          {SEMANA.map(([curto, longo]) => (
            <div key={curto} className="cal-dia-semana" role="columnheader">
              <abbr title={longo}>{curto}</abbr>
            </div>
          ))}
        </div>

        {semanas.map((linha, i) => (
          <div key={i} className="cal-linha" role="row">
            {linha.map((data, j) => {
              if (!data) return <div key={`v${j}`} className="cal-celula cal-celula--fora" role="gridcell" aria-hidden />;
              const d = porData.get(data);
              const eventos = d?.eventos || [];
              const sirvo = eventos.some((ev) => minhaFuncao(ev, idUsuario));
              const selecionado = data === diaSelecionado;
              const classes = [
                "cal-celula",
                data === hoje && "cal-celula--hoje",
                data < hoje && "cal-celula--passado",
                selecionado && "cal-celula--selecionada",
                sirvo && "cal-celula--sirvo",
              ]
                .filter(Boolean)
                .join(" ");
              const rotulo = `${tituloDia(data)}: ${eventos.length ? plural(eventos.length, "evento") : "sem eventos"}${
                sirvo ? ", você serve" : ""
              }${data === hoje ? ", hoje" : ""}`;
              return (
                // Clicar em qualquer parte vazia do dia também escolhe o dia (atalho do mouse);
                // no teclado o foco fica no número do dia (setas, Enter)
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events
                <div
                  key={data}
                  className={classes}
                  role="gridcell"
                  tabIndex={-1}
                  aria-selected={selecionado}
                  onClick={() => onSelecionarDia(data)}
                >
                  <button
                    type="button"
                    className="cal-numero"
                    data-dia={data}
                    tabIndex={selecionado ? 0 : -1}
                    aria-label={rotulo}
                    aria-current={data === hoje ? "date" : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelecionarDia(data);
                    }}
                    onKeyDown={(e) => teclas(e, data)}
                  >
                    {d?.diaNumero ?? deIso(data).getDate()}
                  </button>

                  {/* Computador: etiquetas que abrem o evento. Celular: só pontinhos. */}
                  <div className="cal-eventos">
                    {eventos.slice(0, MAX_ETIQUETAS).map((ev) => {
                      // Vaga aberta só importa em culto que ainda vai acontecer
                      const faltam = ev.status !== "concluida" && ev.data >= hoje ? ev.totais?.vagasDisponiveis ?? 0 : 0;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          tabIndex={-1}
                          className={`cal-etiqueta cal-etiqueta--${ev.status}${minhaFuncao(ev, idUsuario) ? " cal-etiqueta--minha" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAbrirEvento(ev.id);
                          }}
                          title={`${ev.horaInicio} ${ev.nome}`}
                        >
                          <span className="cal-etiqueta__hora">{ev.horaInicio}</span>
                          <span className="cal-etiqueta__nome">{ev.nome}</span>
                          {podeEditar && faltam > 0 && <span className="cal-etiqueta__alerta" aria-hidden />}
                        </button>
                      );
                    })}
                    {eventos.length > MAX_ETIQUETAS && (
                      <span className="cal-mais">+{eventos.length - MAX_ETIQUETAS}</span>
                    )}
                  </div>
                  {eventos.length > 0 && (
                    <div className="cal-pontos" aria-hidden>
                      {eventos.slice(0, 3).map((ev) => (
                        <span key={ev.id} className={`cal-ponto${minhaFuncao(ev, idUsuario) ? " cal-ponto--minha" : ""}`} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <section className="cal-painel" aria-labelledby="cal-painel-titulo" aria-live="polite">
        <header className="cal-painel__topo">
          <div>
            <p className="cal-painel__rotulo">{diaSelecionado === hoje ? "Hoje" : "Dia escolhido"}</p>
            <h3 id="cal-painel-titulo" className="cal-painel__titulo">
              {tituloDia(diaSelecionado)}
            </h3>
          </div>
          {onNovoEvento && (
            <button type="button" className="esc-btn esc-btn--fantasma" onClick={() => onNovoEvento(diaSelecionado)}>
              <Icone nome="calendario" tamanho={16} /> Novo evento
            </button>
          )}
        </header>

        {eventosDoDia.length === 0 ? (
          <p className="cal-painel__vazio">Nenhum evento neste dia.</p>
        ) : (
          <ul className="cal-painel__lista">
            {eventosDoDia.map((ev) => {
              const funcao = minhaFuncao(ev, idUsuario);
              const areas = resumoAreas(ev);
              const faltam = ev.status !== "concluida" && ev.data >= hoje ? ev.totais?.vagasDisponiveis ?? 0 : 0;
              return (
                <li key={ev.id} className={`cal-evento${funcao ? " cal-evento--minha" : ""}`}>
                  <button type="button" className="cal-evento__alvo" onClick={() => onAbrirEvento(ev.id)}>
                    <span className="cal-evento__hora">{faixaHorario(ev.horaInicio, ev.horaFim)}</span>
                    <span className="cal-evento__nome">{ev.nome}</span>
                    <span className="cal-evento__abrir">
                      Ver equipe <Icone nome="proximo" tamanho={16} />
                    </span>
                  </button>
                  <div className="cal-evento__selos">
                    {funcao && <span className="cal-selo cal-selo--minha">Você serve: {funcao}</span>}
                    {podeEditar && ev.status !== "publicada" && (
                      <span className={`cal-selo cal-selo--${ev.status}`}>{rotuloStatus(ev.status)}</span>
                    )}
                    {podeEditar && faltam > 0 && (
                      <span className="cal-selo cal-selo--alerta">{plural(faltam, "vaga aberta", "vagas abertas")}</span>
                    )}
                  </div>
                  {areas.length > 0 ? (
                    <dl className="cal-evento__areas">
                      {areas.map((a) => (
                        <div key={a.nome}>
                          <dt>{a.nome}</dt>
                          <dd>{a.pessoas.length ? a.pessoas.join(", ") : <span className="cal-ninguem">Ninguém escalado</span>}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="cal-ninguem">Sem áreas definidas</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};

export default EscalaCalendario;
