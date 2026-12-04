import React, { useId } from "react";
import {
  camposDaArea,
  funcoesDaArea,
  nomeDaFuncao,
  useEstruturaMinisterios,
} from "../hooks/useEstruturaMinisterios";
import type { FuncaoNoEvento } from "../services/escalaService";
import type { CampoMinisterio } from "../services/ministerioService";
import "../style/AtribuicaoDetalhesForm.css";

interface AtribuicaoDetalhesFormProps {
  nomeArea: string;
  idMinisterio?: number | null;
  /** Funções que valem neste evento (com as vagas do evento). Sem isso, usa as do ministério. */
  funcoesDoEvento?: FuncaoNoEvento[];
  value: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
}

/**
 * Formulário ao escalar alguém: função (as que o ministério configurou), os campos extras
 * do ministério (Músicas, Tom, Link…) e observações. Nada fixo no código.
 */
const AtribuicaoDetalhesForm: React.FC<AtribuicaoDetalhesFormProps> = ({
  nomeArea,
  idMinisterio,
  funcoesDoEvento,
  value,
  onChange,
}) => {
  useEstruturaMinisterios();
  const idBase = useId();
  const funcoes = funcoesDoEvento ?? funcoesDaArea(nomeArea, idMinisterio);
  const campos = camposDaArea(nomeArea, idMinisterio);
  const funcaoAtual = value.funcao || value.instrumento || "";
  // Função escondida/arquivada de uma escala antiga: continua na lista para não sumir ao salvar
  const atualForaDaLista = funcaoAtual && !funcoes.some((f) => f.chave === funcaoAtual);

  const mudar = (chave: string, v: string) => {
    const novo = { ...value, [chave]: v };
    if (chave === "funcao") delete novo.instrumento;
    onChange(novo);
  };

  return (
    <div className="atrib-detalhes-form">
      {(funcoes.length > 0 || atualForaDaLista) && (
        <div className="atrib-detalhe-row">
          <label className="atrib-detalhe-label" htmlFor={`${idBase}-funcao`}>
            Função
          </label>
          <select
            id={`${idBase}-funcao`}
            className="atrib-detalhe-field"
            value={funcaoAtual}
            onChange={(e) => mudar("funcao", e.target.value)}
          >
            <option value="">Sem função definida</option>
            {funcoes.map((f) => (
              <option key={f.chave} value={f.chave}>
                {f.nome}
                {f.vagas != null ? ` · ${f.vagas} ${f.vagas === 1 ? "vaga" : "vagas"}` : ""}
              </option>
            ))}
            {atualForaDaLista && (
              <option value={funcaoAtual}>{nomeDaFuncao(nomeArea, funcaoAtual, idMinisterio)} (fora deste evento)</option>
            )}
          </select>
        </div>
      )}

      {campos.map((campo) => (
        <div key={campo.chave} className="atrib-detalhe-row">
          <label className="atrib-detalhe-label" htmlFor={`${idBase}-${campo.chave}`}>
            {campo.rotulo}
          </label>
          <CampoEntrada
            id={`${idBase}-${campo.chave}`}
            campo={campo}
            valor={value[campo.chave!] || ""}
            onChange={(v) => mudar(campo.chave!, v)}
          />
        </div>
      ))}

      <div className="atrib-detalhe-row">
        <label className="atrib-detalhe-label" htmlFor={`${idBase}-observacoes`}>
          Observações
        </label>
        <textarea
          id={`${idBase}-observacoes`}
          className="atrib-detalhe-field"
          value={value.observacoes || ""}
          onChange={(e) => mudar("observacoes", e.target.value)}
          placeholder="Algo que a pessoa precisa saber (opcional)"
          rows={2}
        />
      </div>
    </div>
  );
};

function CampoEntrada({
  id,
  campo,
  valor,
  onChange,
}: {
  id: string;
  campo: CampoMinisterio;
  valor: string;
  onChange: (v: string) => void;
}) {
  if (campo.tipo === "lista") {
    const fora = valor && !campo.opcoes.includes(valor);
    return (
      <select id={id} className="atrib-detalhe-field" value={valor} onChange={(e) => onChange(e.target.value)}>
        <option value="">-- Selecione --</option>
        {campo.opcoes.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        {fora && <option value={valor}>{valor}</option>}
      </select>
    );
  }
  if (campo.tipo === "texto_longo") {
    return <textarea id={id} className="atrib-detalhe-field" value={valor} onChange={(e) => onChange(e.target.value)} rows={3} />;
  }
  return <input id={id} type="text" className="atrib-detalhe-field" value={valor} onChange={(e) => onChange(e.target.value)} />;
}

export default AtribuicaoDetalhesForm;

/** Resumo curto dos detalhes (função + o que foi preenchido) para o cartão da pessoa */
export function DetalhesResumo({
  detalhes,
  nomeArea,
  idMinisterio,
}: {
  detalhes?: Record<string, string | number | null> | null;
  nomeArea: string;
  idMinisterio?: number | null;
}) {
  useEstruturaMinisterios();
  if (!detalhes || Object.keys(detalhes).length === 0) return null;

  const items: string[] = [];
  const funcao = detalhes.funcao ?? detalhes.instrumento;
  if (funcao != null && String(funcao).trim()) items.push(nomeDaFuncao(nomeArea, String(funcao), idMinisterio));
  for (const c of camposDaArea(nomeArea, idMinisterio)) {
    const v = detalhes[c.chave!];
    if (v != null && String(v).trim()) items.push(String(v));
  }
  if (detalhes.observacoes != null && String(detalhes.observacoes).trim()) items.push(String(detalhes.observacoes));
  if (items.length === 0) return null;
  return (
    <div className="detalhes-resumo">
      {items.map((txt, i) => (
        <span key={i} className="detalhes-resumo-item" title={txt.length > 30 ? txt : undefined}>
          {txt.length <= 30 ? txt : `${txt.slice(0, 27)}…`}
        </span>
      ))}
    </div>
  );
}
