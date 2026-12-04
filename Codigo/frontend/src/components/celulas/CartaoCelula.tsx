import React from "react";
import Icone from "../ui/Icone";
import { Celula, getCelulaImageUrl } from "../../services/celulaService";
import heroCelulas from "../../assets/celulas/hero-celulas.jpg";
import "../../style/celulasModerna.css";

/** Foto padrão quando a célula ainda não tem foto própria */
export const FOTO_PADRAO_CELULA = heroCelulas;

export const DIAS: Record<string, { nome: string; curto: string; ordem: number }> = {
  domingo: { nome: "Domingo", curto: "Domingo", ordem: 0 },
  segunda: { nome: "Segunda-feira", curto: "Segunda", ordem: 1 },
  terça: { nome: "Terça-feira", curto: "Terça", ordem: 2 },
  quarta: { nome: "Quarta-feira", curto: "Quarta", ordem: 3 },
  quinta: { nome: "Quinta-feira", curto: "Quinta", ordem: 4 },
  sexta: { nome: "Sexta-feira", curto: "Sexta", ordem: 5 },
  sábado: { nome: "Sábado", curto: "Sábado", ordem: 6 },
};

/** "20:00:00" → "20h"; "20:30:00" → "20h30" */
export function formatarHora(h?: string | null) {
  if (!h) return "";
  const [hh, mm] = String(h).substring(0, 5).split(":");
  return mm && mm !== "00" ? `${Number(hh)}h${mm}` : `${Number(hh)}h`;
}

/** Público da célula sem o prefixo: "Célula de Mulheres" → "Mulheres" */
export function publico(c: { categoria?: string | null }) {
  return (c.categoria || "Todos").replace(/^Célula de\s+/i, "").trim();
}

/** Endereço por extenso, sem abreviar o estado. */
export function local(c: { modalidade?: string | null; endereco?: string | null }) {
  if (c.modalidade === "online") return "Encontro online";
  const e = (c.endereco || "Belo Horizonte, Minas Gerais").trim();
  return e
    .replace(/\s*\/\s*MG\b/, ", Minas Gerais")
    .replace(/\s+-\s+MG\b/, " – Minas Gerais")
    .replace(/\bapto\.?(?=\s|$)/gi, "apartamento")
    .replace(/\s+-\s+/g, " – ");
}

export function lideres(c: { lideres?: Celula["lideres"]; nome_lider?: string | null }) {
  const nomes = c.lideres?.map((l) => l.nome).filter(Boolean) ?? [];
  if (nomes.length) return nomes.join(" e ");
  return c.nome_lider || "";
}

export interface DadosCartao {
  nome: string;
  categoria?: string | null;
  modalidade?: string | null;
  endereco?: string | null;
  dia_reuniao?: string | null;
  horario_reuniao?: string | null;
  imagem_url?: string | null;
  lideres?: Celula["lideres"];
  nome_lider?: string | null;
}

/**
 * Cartão de uma célula, como aparece na página pública "Células".
 * `fotoUrl` troca a foto (usado na prévia do formulário, antes de salvar).
 */
const CartaoCelula: React.FC<{ celula: DadosCartao; fotoUrl?: string | null; como?: "li" | "div" }> = ({
  celula,
  fotoUrl,
  como = "li",
}) => {
  const foto = fotoUrl || getCelulaImageUrl(celula.imagem_url) || FOTO_PADRAO_CELULA;
  const dia = DIAS[celula.dia_reuniao || ""]?.nome || celula.dia_reuniao || "";
  const hora = formatarHora(celula.horario_reuniao);
  const lider = lideres(celula);
  const online = celula.modalidade === "online";
  const Raiz = como;

  return (
    <Raiz className="cl-cartao">
      <div className="cl-cartao__foto">
        <img src={foto} alt="" loading="lazy" />
        <span className="cl-selo">{publico(celula)}</span>
        {online && <span className="cl-selo cl-selo--online">Online</span>}
      </div>
      <div className="cl-cartao__corpo">
        <h3 className="cl-cartao__nome">{celula.nome || "Nome da célula"}</h3>
        <ul className="cl-cartao__dados">
          {(dia || hora) && (
            <li>
              <Icone nome="calendario" tamanho={16} />
              <span>{[dia, hora].filter(Boolean).join(", às ")}</span>
            </li>
          )}
          <li>
            <Icone nome="mapa" tamanho={16} />
            <span>{local(celula)}</span>
          </li>
          {lider && (
            <li>
              <Icone nome="pessoa" tamanho={16} />
              <span><span className="sr-only">Liderança: </span>{lider}</span>
            </li>
          )}
        </ul>
      </div>
    </Raiz>
  );
};

export default CartaoCelula;
