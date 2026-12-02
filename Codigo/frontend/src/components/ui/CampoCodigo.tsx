import React, { forwardRef, useState } from "react";
import "./CampoCodigo.css";

interface Props {
  id: string;
  valor: string;
  onChange: (valor: string) => void;
  /** Chamado quando os 6 números foram digitados (ou colados) */
  onCompleto?: (valor: string) => void;
  disabled?: boolean;
  invalido?: boolean;
  descricaoId?: string;
  tamanho?: number;
}

/**
 * Código de 6 números em caixinhas. Por baixo é um campo só: aceita colar o código inteiro,
 * o preenchimento automático do celular (autocomplete "one-time-code") e leitores de tela.
 */
const CampoCodigo = forwardRef<HTMLInputElement, Props>(function CampoCodigo(
  { id, valor, onChange, onCompleto, disabled, invalido, descricaoId, tamanho = 6 },
  ref
) {
  const [foco, setFoco] = useState(false);
  const digitos = valor.padEnd(tamanho, " ").slice(0, tamanho).split("");
  const ativo = Math.min(valor.length, tamanho - 1);

  return (
    <div className={`cc${invalido ? " cc--invalido" : ""}${disabled ? " cc--desativado" : ""}`}>
      <input
        ref={ref}
        id={id}
        className="cc__campo"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={tamanho}
        value={valor}
        disabled={disabled}
        aria-invalid={invalido || undefined}
        aria-describedby={descricaoId}
        onFocus={() => setFoco(true)}
        onBlur={() => setFoco(false)}
        onChange={(e) => {
          const limpo = e.target.value.replace(/\D/g, "").slice(0, tamanho);
          onChange(limpo);
          if (limpo.length === tamanho) onCompleto?.(limpo);
        }}
      />
      <div className="cc__caixas" aria-hidden>
        {digitos.map((d, i) => (
          <span
            key={i}
            className={`cc__caixa${d.trim() ? " cc__caixa--cheia" : ""}${foco && i === ativo ? " cc__caixa--ativa" : ""}`}
          >
            {d.trim()}
          </span>
        ))}
      </div>
    </div>
  );
});

export default CampoCodigo;
