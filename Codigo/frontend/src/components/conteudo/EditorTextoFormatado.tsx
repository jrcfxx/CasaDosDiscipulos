import React, { useRef, useState } from "react";
import TextoFormatado from "../ui/TextoFormatado";
import Icone from "../ui/Icone";
import "../../style/editorTextoFormatado.css";

interface Props {
  id: string;
  value: string;
  onChange: (valor: string) => void;
  placeholder?: string;
}

type Acao = {
  rotulo: string;
  dica: string;
  /** texto curto do botão (quando não há ícone que diga bem) */
  marca: React.ReactNode;
  atalho?: string;
  fazer: (s: Selecao) => Selecao;
};

/** Texto e seleção atuais da caixa de texto */
type Selecao = { valor: string; ini: number; fim: number };

/** Envolve o trecho escolhido (ou um exemplo já selecionado, se não houver trecho) */
function envolver(s: Selecao, antes: string, depois: string, exemplo: string): Selecao {
  const escolhido = s.valor.slice(s.ini, s.fim);
  // já está envolvido: tira
  if (
    escolhido &&
    s.valor.slice(s.ini - antes.length, s.ini) === antes &&
    s.valor.slice(s.fim, s.fim + depois.length) === depois
  ) {
    return {
      valor: s.valor.slice(0, s.ini - antes.length) + escolhido + s.valor.slice(s.fim + depois.length),
      ini: s.ini - antes.length,
      fim: s.fim - antes.length,
    };
  }
  const miolo = escolhido || exemplo;
  return {
    valor: s.valor.slice(0, s.ini) + antes + miolo + depois + s.valor.slice(s.fim),
    ini: s.ini + antes.length,
    fim: s.ini + antes.length + miolo.length,
  };
}

/** Coloca (ou tira) um prefixo no começo de cada linha escolhida */
function prefixar(s: Selecao, prefixo: (n: number) => string, reconhece: RegExp, exemplo: string): Selecao {
  const iniLinha = s.valor.lastIndexOf("\n", s.ini - 1) + 1;
  let fimLinha = s.valor.indexOf("\n", s.fim > s.ini && s.valor[s.fim - 1] === "\n" ? s.fim - 1 : s.fim);
  if (fimLinha === -1) fimLinha = s.valor.length;
  const trecho = s.valor.slice(iniLinha, fimLinha);
  const linhas = trecho === "" ? [exemplo] : trecho.split("\n");
  const todas = linhas.filter((l) => l.trim()).every((l) => reconhece.test(l));
  let n = 0;
  const novas = linhas.map((l) => {
    if (!l.trim()) return l;
    if (todas) return l.replace(reconhece, "");
    n += 1;
    return prefixo(n) + l.replace(reconhece, "");
  });
  const novo = novas.join("\n");
  return {
    valor: s.valor.slice(0, iniLinha) + novo + s.valor.slice(fimLinha),
    ini: iniLinha,
    fim: iniLinha + novo.length,
  };
}

/** Insere um bloco em linhas próprias (com linha em branco antes e depois) */
function inserirBloco(s: Selecao, abre: string, fecha: string, exemplo: string): Selecao {
  const escolhido = s.valor.slice(s.ini, s.fim).trim() || exemplo;
  const antes = s.valor.slice(0, s.ini).replace(/\s*$/, "");
  const depois = s.valor.slice(s.fim).replace(/^\s*/, "");
  const sepAntes = antes ? "\n\n" : "";
  const sepDepois = depois ? "\n\n" : "\n";
  const inicioMiolo = antes.length + sepAntes.length + abre.length;
  return {
    valor: antes + sepAntes + abre + escolhido + fecha + sepDepois + depois,
    ini: inicioMiolo,
    fim: inicioMiolo + escolhido.length,
  };
}

const ACOES: Acao[] = [
  {
    rotulo: "Título",
    dica: "Título de uma parte da aula (## no começo da linha)",
    marca: <span className="etf-marca-titulo">Título</span>,
    fazer: (s) => prefixar(s, () => "## ", /^#{2,3}\s+/, "Título"),
  },
  {
    rotulo: "Subtítulo",
    dica: "Subtítulo (### no começo da linha)",
    marca: <span className="etf-marca-sub">Subtítulo</span>,
    fazer: (s) => prefixar(s, () => "### ", /^#{2,3}\s+/, "Subtítulo"),
  },
  {
    rotulo: "Negrito",
    dica: "Negrito (**texto**) · Ctrl+B",
    marca: <strong>Negrito</strong>,
    atalho: "b",
    fazer: (s) => envolver(s, "**", "**", "texto em negrito"),
  },
  {
    rotulo: "Itálico",
    dica: "Itálico (*texto*) · Ctrl+I",
    marca: <em>Itálico</em>,
    atalho: "i",
    fazer: (s) => envolver(s, "*", "*", "texto em itálico"),
  },
  {
    rotulo: "Versículo ou citação",
    dica: "Versículo em destaque (> no começo). A referência entre parênteses no fim aparece menor.",
    marca: "“ Versículo”",
    fazer: (s) => prefixar(s, () => "> ", /^>\s?/, "“Texto do versículo.” (Jo 3.16)"),
  },
  {
    rotulo: "Lista",
    dica: "Lista com marcadores (- no começo de cada linha)",
    marca: "• Lista",
    fazer: (s) => prefixar(s, () => "- ", /^\s*(?:[-•]|\d{1,3}[.)])\s+/, "Item"),
  },
  {
    rotulo: "Lista numerada",
    dica: "Lista numerada (1. 2. 3.)",
    marca: "1. Numerada",
    fazer: (s) => prefixar(s, (n) => `${n}. `, /^\s*(?:[-•]|\d{1,3}[.)])\s+/, "Item"),
  },
  {
    rotulo: "Lacuna",
    dica: "Espaço para completar (____)",
    marca: "___ Lacuna",
    fazer: (s) => {
      const r = envolver({ ...s, fim: s.ini }, "", "", "____");
      return { ...r, ini: r.fim, fim: r.fim };
    },
  },
  {
    rotulo: "Caixa de resumo",
    dica: "Caixa dourada para o que é importante guardar",
    marca: (
      <>
        <Icone nome="estrela" tamanho={14} /> Resumo
      </>
    ),
    fazer: (s) => inserirBloco(s, "::: resumo\n", "\n:::", "O principal desta aula em poucas linhas."),
  },
  {
    rotulo: "Caixa de atividades",
    dica: "Caixa verde de atividades e reflexão (vai no fim da aula)",
    marca: (
      <>
        <Icone nome="broto" tamanho={14} /> Atividades
      </>
    ),
    fazer: (s) =>
      inserirBloco(
        s,
        "::: atividades\n",
        "\n:::",
        "### Para refletir\n\n1. Primeira pergunta?\n2. Segunda pergunta?"
      ),
  },
];

/**
 * Caixa do "Texto longo" das aulas com botões de formatação e pré-visualização.
 * O texto fica guardado com marcações simples (ver utils/textoFormatado.ts), então a administração
 * continua podendo editar tudo pelo sistema.
 */
const EditorTextoFormatado: React.FC<Props> = ({ id, value, onChange, placeholder }) => {
  const caixa = useRef<HTMLTextAreaElement>(null);
  const [aba, setAba] = useState<"escrever" | "ver">("escrever");

  const aplicar = (acao: Acao) => {
    const el = caixa.current;
    if (!el) return;
    const r = acao.fazer({ valor: el.value, ini: el.selectionStart, fim: el.selectionEnd });
    onChange(r.valor);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.ini, r.fim);
    });
  };

  const teclas = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const acao = ACOES.find((a) => a.atalho === e.key.toLowerCase());
    if (acao) {
      e.preventDefault();
      aplicar(acao);
    }
  };

  const linhas = Math.min(28, Math.max(8, value.split("\n").length + 2));

  return (
    <div className="etf">
      <div className="etf-topo">
        <div className="etf-abas" role="tablist" aria-label="Modo do texto">
          <button
            type="button"
            role="tab"
            id={`${id}-aba-escrever`}
            aria-selected={aba === "escrever"}
            aria-controls={`${id}-painel-escrever`}
            className={`etf-aba${aba === "escrever" ? " etf-aba--ativa" : ""}`}
            onClick={() => setAba("escrever")}
          >
            <Icone nome="editar" tamanho={14} /> Escrever
          </button>
          <button
            type="button"
            role="tab"
            id={`${id}-aba-ver`}
            aria-selected={aba === "ver"}
            aria-controls={`${id}-painel-ver`}
            className={`etf-aba${aba === "ver" ? " etf-aba--ativa" : ""}`}
            onClick={() => setAba("ver")}
          >
            <Icone nome="olho" tamanho={14} /> Como o discípulo vê
          </button>
        </div>
      </div>

      {aba === "escrever" ? (
        <div id={`${id}-painel-escrever`} role="tabpanel" aria-labelledby={`${id}-aba-escrever`}>
          <p className="etf-guia" id={`${id}-guia`}>
            <strong>Como usar:</strong> selecione um trecho do texto e clique no botão. Sem selecionar nada, o botão
            coloca um exemplo no lugar do cursor para você trocar pelo seu texto.
          </p>
          <div className="etf-barra" role="toolbar" aria-label="Formatação do texto" aria-controls={id}>
            {ACOES.map((a, i) => (
              <React.Fragment key={a.rotulo}>
                {(i === 2 || i === 4 || i === 8) && <span className="etf-divisor" aria-hidden />}
                <button
                  type="button"
                  className="etf-botao"
                  onClick={() => aplicar(a)}
                  title={a.dica}
                >
                  {a.marca}
                </button>
              </React.Fragment>
            ))}
          </div>
          <textarea
            id={id}
            ref={caixa}
            className="etf-texto"
            value={value}
            rows={linhas}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={teclas}
            placeholder={placeholder || "Escreva a aula aqui. Use os botões acima para títulos, negrito, versículos e caixas."}
            spellCheck
            aria-describedby={`${id}-guia ${id}-aviso`}
          />
          <p className="etf-aviso" id={`${id}-aviso`}>
            <Icone nome="alerta" tamanho={14} />
            <span>
              Os sinais como <code>##</code>, <code>**</code>, <code>&gt;</code> e <code>:::</code> são a formatação: o
              discípulo não vê esses sinais. Se apagar um deles, aquela parte vira texto comum. Antes de salvar, confira em{" "}
              <strong>Como o discípulo vê</strong>.
            </span>
          </p>
          <details className="etf-ajuda">
            <summary>O que cada sinal faz</summary>
            <dl>
              <div><dt>## Título</dt><dd>Título de uma parte da aula</dd></div>
              <div><dt>### Subtítulo</dt><dd>Título menor, dentro de uma parte</dd></div>
              <div><dt>**texto**</dt><dd>Texto em negrito</dd></div>
              <div><dt>*texto*</dt><dd>Texto em itálico</dd></div>
              <div><dt>&gt; “Versículo.” (Jo 3.16)</dt><dd>Versículo em destaque; a referência entre parênteses aparece menor</dd></div>
              <div><dt>- item</dt><dd>Lista com marcadores; dois espaços antes do “-” fazem um subitem</dd></div>
              <div><dt>1. item</dt><dd>Lista numerada</dd></div>
              <div><dt>____</dt><dd>Linha para o discípulo completar (na cabeça ou no caderno)</dd></div>
              <div><dt>::: resumo … :::</dt><dd>Caixa dourada “Para guardar”: o que ficar entre as duas linhas com ::: aparece dentro dela</dd></div>
              <div><dt>::: atividades … :::</dt><dd>Caixa verde “Atividades e reflexão”, para o fim da aula</dd></div>
              <div><dt>| A | B |</dt><dd>Tabela: uma linha por fileira, colunas separadas por |, e a 2ª linha |---|---|</dd></div>
            </dl>
            <p>Deixe uma linha em branco entre um parágrafo e outro. Para uma aula nova, adicione outro bloco “Texto longo” abaixo.</p>
          </details>
        </div>
      ) : (
        <div
          id={`${id}-painel-ver`}
          role="tabpanel"
          aria-labelledby={`${id}-aba-ver`}
          className="etf-previa"
        >
          {/* No editor a seção é h2, então os títulos do texto começam em h3 */}
          {value.trim() ? <TextoFormatado texto={value} nivelTitulo={3} /> : <p className="etf-vazio">Nada escrito ainda.</p>}
        </div>
      )}
    </div>
  );
};

export default EditorTextoFormatado;
