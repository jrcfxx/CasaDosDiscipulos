import React, { useId, useState } from "react";
import type { EscalaAtribuicao, FuncaoNoEvento } from "../../services/escalaService";
import BotaoCarregando from "../ui/BotaoCarregando";

export type AjusteFuncao = { id_ministerio_funcao: number; vagas: number | null; oculta: boolean };

/**
 * Ajuste só deste evento: esconder funções que não vão ter (ex.: sem bateria no culto de oração)
 * ou mudar as vagas. O padrão continua o do ministério. Fica fechado até o líder pedir.
 */
export default function AjusteFuncoesEvento({
  funcoes,
  atribuicoes,
  onSalvar,
  onFechar,
}: {
  funcoes: FuncaoNoEvento[];
  atribuicoes: EscalaAtribuicao[];
  onSalvar: (ajustes: AjusteFuncao[]) => Promise<boolean>;
  onFechar: () => void;
}) {
  const id = useId();
  const ativas = funcoes.filter((f) => f.ativo !== false);
  const [linhas, setLinhas] = useState(() =>
    ativas.map((f) => ({
      f,
      mostrar: !f.oculta_no_evento,
      // Vagas só aparece preenchida quando difere do padrão do ministério
      vagas: f.vagas_padrao !== undefined && f.vagas !== f.vagas_padrao && f.vagas != null ? String(f.vagas) : "",
    }))
  );
  const [salvando, setSalvando] = useState(false);
  const pessoasNa = (chave: string) =>
    atribuicoes.filter((a) => String(a.detalhes?.funcao ?? a.detalhes?.instrumento ?? "") === chave).length;

  const salvar = async () => {
    setSalvando(true);
    const ok = await onSalvar(
      linhas.map((l) => ({
        id_ministerio_funcao: l.f.id_ministerio_funcao,
        oculta: !l.mostrar,
        vagas: l.vagas === "" ? null : Math.max(1, Math.min(99, Math.floor(Number(l.vagas)))),
      }))
    );
    setSalvando(false);
    if (ok) onFechar();
  };

  return (
    <div className="ajuste-funcoes" role="group" aria-labelledby={`${id}-titulo`}>
      <p id={`${id}-titulo`} className="ajuste-funcoes__titulo">
        Só neste evento
      </p>
      <ul className="ajuste-funcoes__lista">
        {linhas.map((l, i) => {
          const pessoas = pessoasNa(l.f.chave);
          const padrao = l.f.vagas_padrao === undefined ? l.f.vagas : l.f.vagas_padrao;
          return (
            <li key={l.f.id_ministerio_funcao} className={`ajuste-funcoes__linha${l.mostrar ? "" : " ajuste-funcoes__linha--fora"}`}>
              <label className="ajuste-funcoes__nome" title={pessoas > 0 && l.mostrar ? "Tem gente escalada nesta função" : undefined}>
                <input
                  type="checkbox"
                  checked={l.mostrar}
                  disabled={pessoas > 0 && l.mostrar}
                  onChange={(e) => setLinhas((p) => p.map((x, k) => (k === i ? { ...x, mostrar: e.target.checked } : x)))}
                />
                {l.f.nome}
              </label>
              <input
                type="number"
                className="ajuste-funcoes__vagas"
                min={1}
                max={99}
                inputMode="numeric"
                value={l.vagas}
                disabled={!l.mostrar}
                placeholder={padrao == null ? "∞" : String(padrao)}
                onChange={(e) => setLinhas((p) => p.map((x, k) => (k === i ? { ...x, vagas: e.target.value } : x)))}
                aria-label={`Vagas de ${l.f.nome} neste evento (padrão: ${padrao == null ? "sem limite" : padrao})`}
              />
            </li>
          );
        })}
      </ul>
      <p className="ajuste-funcoes__dica">Desmarque o que não vai ter. Vagas vazias seguem o padrão do ministério.</p>
      <div className="ajuste-funcoes__acoes">
        <button type="button" className="ajuste-funcoes__btn" onClick={onFechar} disabled={salvando}>
          Cancelar
        </button>
        <BotaoCarregando
          type="button"
          className="ajuste-funcoes__btn ajuste-funcoes__btn--primario"
          carregando={salvando}
          textoCarregando="Salvando…"
          onClick={salvar}
        >
          Aplicar
        </BotaoCarregando>
      </div>
    </div>
  );
}
