import { describe, it, expect, vi } from "vitest";

// As fontes e o símbolo são arquivos (?url / .png): nos testes não precisam existir
vi.mock("./pdfMarca", () => ({
  COR: {
    azul: [193, 211, 227],
    marinho: [0, 50, 108],
    laranja: [239, 153, 25],
    laranjaEscuro: [168, 101, 10],
    creme: [255, 250, 240],
    grafite: [42, 47, 47],
    grafiteSuave: [92, 99, 99],
  },
  FONTE: { texto: "Montserrat", semi: "MontserratSemi", titulo: "Anton" },
  dataDeHoje: () => "4 de dezembro de 2026",
  desenharSimbolo: async () => {},
  marcaDagua: async () => {},
  usarFontesDaMarca: async () => false,
  nomeArquivoPdf: (n: string) => `${n}.pdf`,
}));

const { distribuirLarguras, nomeCurto } = await import("./pdfDocumento");
const { paginarLinhas } = await import("./pdfModulo");

describe("larguras das colunas", () => {
  it("cabe tudo: cada coluna ganha o natural e o resto é dividido na proporção", () => {
    const l = distribuirLarguras([{ minimo: 20, natural: 100 }, { minimo: 20, natural: 50 }], 300);
    expect(l[0] + l[1]).toBeCloseTo(300);
    expect(l[0]).toBeCloseTo(200);
  });
  it("não cabe o natural: ninguém fica abaixo do mínimo (nome não é partido)", () => {
    const l = distribuirLarguras([{ minimo: 60, natural: 300 }, { minimo: 40, natural: 60 }], 200);
    expect(l[0]).toBeGreaterThanOrEqual(60);
    expect(l[1]).toBeGreaterThanOrEqual(40);
    expect(l[0] + l[1]).toBeCloseTo(200);
  });
  it("coluna de largura fixa é respeitada", () => {
    const l = distribuirLarguras([{ minimo: 30, natural: 30, fixa: 30 }, { minimo: 10, natural: 80 }], 200);
    expect(l[0]).toBe(30);
    expect(l[1]).toBeCloseTo(170);
  });
});

describe("nome curto nas tabelas", () => {
  it("primeiro e último nome", () => {
    expect(nomeCurto("Felipe Henrique Marçal S. Gonçalves")).toBe("Felipe Gonçalves");
    expect(nomeCurto("Ana Paula")).toBe("Ana Paula");
  });
  it("não termina em partícula (da, dos...)", () => {
    expect(nomeCurto("Maria das Dores da")).toBe("Maria Dores");
  });
});

describe("PDF do módulo: aula nova", () => {
  const linha = (h: number, quebra = false) => ({ h, quebra });
  it("aula anterior ocupou só o alto da página: a nova continua na mesma página", () => {
    const pos = paginarLinhas([linha(100), linha(20, true)], 0, 1000);
    expect(pos[1].pagina).toBe(0);
  });
  it("página já mais que meio cheia: a aula nova vai para a próxima", () => {
    const pos = paginarLinhas([linha(600), linha(20, true)], 0, 1000);
    expect(pos[1].pagina).toBe(1);
  });
});
