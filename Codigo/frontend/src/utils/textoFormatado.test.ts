import { describe, it, expect } from "vitest";
import { lerInline, lerTextoFormatado, separarReferencia, minutosDeLeitura } from "./textoFormatado";

describe("lerInline", () => {
  it("lê negrito, itálico, lacuna e link", () => {
    expect(lerInline("a **b** *c* ____ https://x.com/y.")).toEqual([
      { t: "texto", v: "a " },
      { t: "negrito", filhos: [{ t: "texto", v: "b" }] },
      { t: "texto", v: " " },
      { t: "italico", filhos: [{ t: "texto", v: "c" }] },
      { t: "texto", v: " " },
      { t: "lacuna" },
      { t: "texto", v: " " },
      { t: "link", url: "https://x.com/y" },
      { t: "texto", v: "." },
    ]);
  });

  it("aceita itálico dentro do negrito e deixa asterisco solto como texto", () => {
    expect(lerInline("**a *b***")[0].t).toBe("negrito");
    expect(lerInline("5 * 3")).toEqual([{ t: "texto", v: "5 * 3" }]);
  });

  it("não transforma javascript: em link", () => {
    expect(lerInline("javascript:alert(1)").every((p) => p.t === "texto")).toBe(true);
  });
});

describe("separarReferencia", () => {
  it("separa a referência bíblica ou o autor do fim", () => {
    expect(separarReferencia("“Fiel é Deus.” (1Co 1:9)")).toEqual({ texto: "“Fiel é Deus.”", referencia: "(1Co 1:9)" });
    expect(separarReferencia('"O caráter é uma escolha." — John C. Maxwell')).toEqual({
      texto: '"O caráter é uma escolha."',
      referencia: "John C. Maxwell",
    });
    expect(separarReferencia("Sem referência aqui")).toEqual({ texto: "Sem referência aqui" });
  });
});

describe("lerTextoFormatado", () => {
  it("texto simples continua como parágrafos (compatível com o conteúdo antigo)", () => {
    const b = lerTextoFormatado("Primeira linha\nsegunda linha\n\nOutro parágrafo");
    expect(b.map((x) => x.t)).toEqual(["paragrafo", "paragrafo"]);
    expect(b[0].t === "paragrafo" && b[0].linhas.length).toBe(2);
  });

  it("monta títulos, citação, listas com subitens, tabela e caixas", () => {
    const b = lerTextoFormatado(
      [
        "## Nossa história",
        "> “Versículo.” (Jo 3.16)",
        "- **Lanche**",
        "  - Simples",
        "- [ ] Opção",
        "3. Três",
        "4. Quatro",
        "",
        "| A | B |",
        "|---|---|",
        "| 1 | 2 |",
        "",
        "::: atividades",
        "### Para refletir",
        "1. Pergunta?",
        ":::",
      ].join("\n")
    );
    expect(b.map((x) => x.t)).toEqual(["titulo", "citacao", "lista", "lista", "tabela", "caixa"]);
    const lista = b[2];
    expect(lista.t === "lista" && lista.itens[0].subitens.length).toBe(1);
    expect(lista.t === "lista" && lista.itens[1].marcar).toBe(true);
    expect(b[3].t === "lista" && b[3].inicio).toBe(3);
    const caixa = b[5];
    expect(caixa.t === "caixa" && caixa.tipo).toBe("atividades");
    expect(caixa.t === "caixa" && caixa.blocos.map((x) => x.t)).toEqual(["titulo", "lista"]);
  });
});

describe("minutosDeLeitura", () => {
  it("conta ao menos 1 minuto", () => {
    expect(minutosDeLeitura("curto")).toBe(1);
    expect(minutosDeLeitura("palavra ".repeat(1000))).toBe(5);
  });
});
