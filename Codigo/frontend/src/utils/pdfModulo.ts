/**
 * PDF do conteúdo de um módulo da Escola de Discípulos, em "papel claro" e com texto de verdade
 * (nítido, selecionável e leve), na identidade da Casa:
 *  - capa em azul-marinho com o título em Anton, o símbolo da Casa e o sumário com páginas e links;
 *  - cada aula começa numa página nova, a não ser que a anterior tenha ocupado só o alto da página
 *    (aí continua ali, sem deixar meia folha em branco); títulos em marinho, versículos com barra azul-clara,
 *    listas, tabelas, lacunas e as caixas "Para guardar" (azul) e "Atividades" (laranja suave);
 *  - cabeçalho e rodapé de uma linha só, para o conteúdo aproveitar a página.
 * O texto vem no formato de utils/textoFormatado.ts (o mesmo que o discípulo vê na tela).
 */
import type { jsPDF } from "jspdf";
import { lerTextoFormatado, type Bloco, type Inline, type ItemLista } from "./textoFormatado";
import { COR, FONTE, type Rgb, dataDeHoje, desenharSimbolo, marcaDagua, nomeArquivoPdf, usarFontesDaMarca } from "./pdfMarca";

export interface ParteModulo {
  /** Título do bloco, ex.: "Aula 1 · A Casa" */
  titulo: string;
  tipo: string;
  conteudo: string;
}

export interface DadosPdfModulo {
  titulo: string;
  descricao?: string;
  partes: ParteModulo[];
}

// ------------------------------------------------------------------ medidas (pt)
const PAG = { largura: 595.28, altura: 841.89 };
const MARGEM_X = 56;
const LARGURA = PAG.largura - MARGEM_X * 2;
const TOPO = 66;
const BASE = PAG.altura - 54;

const TEXTO = { tam: 10.5, entre: 16 };
/** Fração da página já usada a partir da qual a próxima aula começa numa página nova */
export const PAGINA_MEIO_CHEIA = 0.5;

/** Mistura duas cores (t = quanto da primeira) */
function mistura(a: Rgb, b: Rgb, t: number): Rgb {
  return [0, 1, 2].map((i) => Math.round(a[i] * t + b[i] * (1 - t))) as unknown as Rgb;
}
const FUNDO_CITACAO = mistura(COR.azul, COR.creme, 0.32);
const FUNDO_RESUMO = mistura(COR.azul, COR.creme, 0.42);
const FUNDO_ATIVIDADES = mistura(COR.laranja, COR.creme, 0.13);
const FUNDO_LISTRA = mistura(COR.azul, COR.creme, 0.18);

// ------------------------------------------------------------------ texto em linha
type Estilo = "normal" | "bold" | "italic" | "bolditalic" | "semi";

interface Trecho {
  texto: string;
  estilo: Estilo;
  lacuna?: boolean;
  link?: string;
}

/** Converte o texto em linha do formato (negrito, itálico, lacuna, link) em trechos com estilo */
function trechos(partes: Inline[], negrito = false, italico = false): Trecho[] {
  const estilo = (): Estilo => (negrito && italico ? "bolditalic" : negrito ? "bold" : italico ? "italic" : "normal");
  return partes.flatMap((p): Trecho[] => {
    switch (p.t) {
      case "texto":
        return [{ texto: p.v, estilo: estilo() }];
      case "negrito":
        return trechos(p.filhos, true, italico);
      case "italico":
        return trechos(p.filhos, negrito, true);
      case "lacuna":
        return [{ texto: "", estilo: estilo(), lacuna: true }];
      case "link":
        return [{ texto: p.url, estilo: estilo(), link: p.url }];
      default:
        return [];
    }
  });
}

const simples = (texto: string, estilo: Estilo = "normal"): Trecho[] => [{ texto, estilo }];

interface Pedaco extends Trecho {
  largura: number;
}

interface Tipo {
  tam: number;
  entre: number;
  cor: Rgb;
  /** força um estilo (ex.: títulos em negrito) */
  estilo?: Estilo;
}

/** Desenhador com as fontes da marca (ou Helvetica, se não carregarem) */
class Escritor {
  constructor(
    readonly pdf: jsPDF,
    readonly marca: boolean
  ) {}

  fonte(estilo: Estilo, tam: number) {
    const { pdf } = this;
    if (!this.marca) {
      const mapa: Record<Estilo, string> = { normal: "normal", bold: "bold", italic: "italic", bolditalic: "bolditalic", semi: "bold" };
      pdf.setFont("helvetica", mapa[estilo]);
    } else if (estilo === "semi") {
      pdf.setFont(FONTE.semi, "normal");
    } else {
      pdf.setFont(FONTE.texto, estilo);
    }
    pdf.setFontSize(tam);
  }

  titulo(tam: number) {
    if (this.marca) this.pdf.setFont(FONTE.titulo, "normal");
    else this.pdf.setFont("helvetica", "bold");
    this.pdf.setFontSize(tam);
  }

  largura(texto: string, estilo: Estilo, tam: number) {
    this.fonte(estilo, tam);
    return this.pdf.getTextWidth(texto);
  }

  /** Quebra os trechos em linhas que cabem na largura */
  quebrar(lista: Trecho[], largura: number, tipo: Tipo): Pedaco[][] {
    const linhas: Pedaco[][] = [[]];
    let usada = 0;
    const LACUNA = 64;
    const novaLinha = () => {
      const atual = linhas[linhas.length - 1];
      while (atual.length && !atual[atual.length - 1].texto.trim() && !atual[atual.length - 1].lacuna) atual.pop();
      linhas.push([]);
      usada = 0;
    };
    for (const t of lista) {
      const estilo = tipo.estilo ?? t.estilo;
      if (t.lacuna) {
        if (usada + LACUNA > largura && usada > 0) novaLinha();
        linhas[linhas.length - 1].push({ ...t, estilo, largura: LACUNA });
        usada += LACUNA;
        continue;
      }
      const partes = t.texto.replace(/\s+/g, " ").split(/( )/);
      for (const p of partes) {
        if (!p) continue;
        const atual = linhas[linhas.length - 1];
        if (p === " " && !atual.length) continue;
        let w = this.largura(p, estilo, tipo.tam);
        if (usada + w > largura + 0.01 && p !== " " && usada > 0) {
          novaLinha();
        }
        if (p === " " && usada + w > largura) continue;
        // palavra maior que a linha inteira (endereço longo): corta em pedaços
        let resto = p;
        while (w > largura) {
          let n = resto.length;
          while (n > 1 && this.largura(resto.slice(0, n), estilo, tipo.tam) > largura - usada) n--;
          linhas[linhas.length - 1].push({ ...t, texto: resto.slice(0, n), estilo, largura: this.largura(resto.slice(0, n), estilo, tipo.tam) });
          novaLinha();
          resto = resto.slice(n);
          w = this.largura(resto, estilo, tipo.tam);
        }
        if (resto) {
          linhas[linhas.length - 1].push({ ...t, texto: resto, estilo, largura: w });
          usada += w;
        }
      }
    }
    const ultima = linhas[linhas.length - 1];
    while (ultima.length && !ultima[ultima.length - 1].texto.trim() && !ultima[ultima.length - 1].lacuna) ultima.pop();
    return linhas.filter((l, i) => l.length || i === 0);
  }

  /** Desenha uma linha já quebrada; y é o topo da linha */
  desenharLinha(linha: Pedaco[], x: number, y: number, tipo: Tipo) {
    const { pdf } = this;
    const base = y + (tipo.entre - tipo.tam) / 2 + tipo.tam * 0.8;
    let cx = x;
    for (const p of linha) {
      if (p.lacuna) {
        pdf.setDrawColor(...COR.grafiteSuave);
        pdf.setLineWidth(0.6);
        pdf.line(cx + 2, base + 1.5, cx + p.largura - 2, base + 1.5);
      } else {
        this.fonte(p.estilo, tipo.tam);
        pdf.setTextColor(...(p.link ? COR.marinho : tipo.cor));
        pdf.text(p.texto, cx, base);
        if (p.link) {
          pdf.setDrawColor(...COR.marinho);
          pdf.setLineWidth(0.4);
          pdf.line(cx, base + 1.2, cx + p.largura, base + 1.2);
          pdf.link(cx, base - tipo.tam * 0.8, p.largura, tipo.tam, { url: p.link });
        }
      }
      cx += p.largura;
    }
  }
}

// ------------------------------------------------------------------ fila de linhas e paginação
interface Caixa {
  tipo: "resumo" | "atividades" | "citacao";
  x: number;
  largura: number;
}

interface Linha {
  h: number;
  /** espaço antes (some no topo da página) */
  antes?: number;
  desenhar?: (x: number, y: number) => void;
  caixa?: Caixa;
  /** não fica sozinha no fim da página (títulos) */
  grudar?: boolean;
  /** começa numa página nova (se a página atual já estiver mais que meio cheia) */
  quebra?: boolean;
  /** para o sumário: índice da parte que começa aqui */
  parte?: number;
  /** linha de tabela: repete o cabeçalho quando cai no topo de uma página nova */
  cabecalho?: Linha;
}

interface Posicao {
  linha: Linha;
  pagina: number;
  y: number;
}

/** Distribui as linhas nas páginas; devolve a posição de cada uma */
export function paginarLinhas(linhas: Linha[], topo = TOPO, base = BASE): Posicao[] {
  const pos: Posicao[] = [];
  let pagina = 0;
  let y = topo;
  const novaPagina = () => {
    pagina++;
    y = topo;
  };
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    // Aula nova: página nova, salvo se a atual ainda tem mais da metade livre (evita meia folha em branco)
    if (l.quebra && (pos.length || pagina > 0) && y > topo + (base - topo) * PAGINA_MEIO_CHEIA) novaPagina();
    let antes = y === topo ? 0 : l.antes ?? 0;
    // título grudado no que vem depois: se os dois não cabem, já vai para a próxima página
    let altura = antes + l.h;
    if (l.grudar && linhas[i + 1]) altura += (linhas[i + 1].antes ?? 0) + linhas[i + 1].h;
    if (y + altura > base && y > topo) {
      novaPagina();
      antes = 0;
      if (l.cabecalho) {
        pos.push({ linha: l.cabecalho, pagina, y });
        y += l.cabecalho.h;
      }
    }
    y += antes;
    pos.push({ linha: l, pagina, y });
    y += l.h;
  }
  return pos;
}

// ------------------------------------------------------------------ montagem do conteúdo
class Montador {
  linhas: Linha[] = [];

  constructor(readonly e: Escritor) {}

  /** Parágrafo (ou qualquer texto corrido) */
  texto(lista: Trecho[], x: number, largura: number, tipo: Tipo, extra: Partial<Linha> = {}) {
    const quebradas = this.e.quebrar(lista, largura, tipo);
    quebradas.forEach((linha, i) => {
      this.linhas.push({
        h: tipo.entre,
        antes: i === 0 ? extra.antes : 0,
        caixa: extra.caixa,
        grudar: extra.grudar,
        quebra: i === 0 ? extra.quebra : false,
        parte: i === 0 ? extra.parte : undefined,
        desenhar: (_x, y) => this.e.desenharLinha(linha, x, y, tipo),
      });
    });
  }

  espaco(h: number, caixa?: Caixa) {
    this.linhas.push({ h, caixa });
  }

  abrirAula(numero: string, titulo: string, parte: number) {
    const { e } = this;
    const linhasTitulo = (() => {
      e.titulo(23);
      return e.pdf.splitTextToSize(titulo.toUpperCase(), LARGURA) as string[];
    })();
    this.linhas.push({
      h: numero ? 18 : 0,
      antes: 34,
      quebra: true,
      parte,
      grudar: true,
      desenhar: (x, y) => {
        if (!numero) return;
        e.pdf.setFillColor(...COR.laranja);
        e.pdf.circle(x + 3, y + 6, 3, "F");
        e.fonte("bold", 8);
        e.pdf.setTextColor(...COR.laranjaEscuro);
        e.pdf.setCharSpace(1.6);
        e.pdf.text(numero.toUpperCase(), x + 11, y + 9);
        e.pdf.setCharSpace(0);
      },
    });
    linhasTitulo.forEach((t, i) => {
      this.linhas.push({
        h: 27,
        grudar: true,
        desenhar: (x, y) => {
          e.titulo(23);
          e.pdf.setTextColor(...COR.marinho);
          e.pdf.text(t, x, y + 22);
          if (i === linhasTitulo.length - 1) {
            e.pdf.setFillColor(...COR.azul);
            e.pdf.rect(x, y + 33, 44, 3, "F");
          }
        },
      });
    });
    this.espaco(24);
  }

  blocos(blocos: Bloco[], x: number, largura: number, caixa?: Caixa) {
    const corpo: Tipo = { tam: TEXTO.tam, entre: TEXTO.entre, cor: COR.grafite };
    for (const b of blocos) {
      switch (b.t) {
        case "titulo": {
          const maior = b.nivel === 2 && !caixa;
          const tipo: Tipo = maior
            ? { tam: 13.5, entre: 19, cor: COR.marinho, estilo: "bold" }
            : { tam: 11.5, entre: 16, cor: caixa?.tipo === "atividades" ? COR.laranjaEscuro : COR.marinho, estilo: "semi" };
          const antes = this.linhas.length ? (maior ? 16 : 11) : 0;
          const inicio = this.linhas.length;
          this.texto(trechos(b.conteudo), x, largura, tipo, { antes, caixa, grudar: true });
          if (maior) {
            const primeira = this.linhas[inicio];
            const desenhar = primeira.desenhar!;
            primeira.desenhar = (lx, y) => {
              this.e.pdf.setFillColor(...COR.laranja);
              this.e.pdf.rect(x - 14, y + 7, 7, 2.6, "F");
              desenhar(lx, y);
            };
          }
          this.espaco(maior ? 4 : 2, caixa);
          break;
        }
        case "paragrafo": {
          b.linhas.forEach((l, i) => this.texto(trechos(l), x, largura, corpo, { antes: i === 0 ? 7 : 0, caixa }));
          break;
        }
        case "citacao": {
          const cit: Caixa = { tipo: "citacao", x, largura };
          const tipo: Tipo = { tam: 10.5, entre: 16, cor: COR.grafite };
          this.espaco(9, caixa);
          this.linhas.push({ h: 9, caixa: cit });
          this.texto(
            trechos(b.conteudo).map((t) => ({ ...t, estilo: t.estilo === "bold" ? "bolditalic" : t.estilo === "normal" ? "italic" : t.estilo })),
            x + 16,
            largura - 30,
            tipo,
            { caixa: cit }
          );
          if (b.referencia) {
            this.texto(simples(b.referencia, "bold"), x + 16, largura - 30, { tam: 8.5, entre: 14, cor: COR.marinho }, { antes: 3, caixa: cit });
          }
          this.linhas.push({ h: 9, caixa: cit });
          this.espaco(4, caixa);
          break;
        }
        case "lista": {
          this.espaco(5, caixa);
          this.lista(b.itens, b.numerada, b.inicio, x, largura, caixa);
          break;
        }
        case "tabela":
          this.tabela(b.cabecalho, b.linhas, x, largura, caixa);
          break;
        case "caixa": {
          const PAD = 14;
          const nova: Caixa = { tipo: b.tipo, x, largura };
          const rotulo = b.tipo === "resumo" ? "PARA GUARDAR" : "ATIVIDADES E REFLEXÃO";
          const corRotulo = b.tipo === "resumo" ? COR.marinho : COR.laranjaEscuro;
          this.espaco(10);
          this.linhas.push({
            h: PAD + 14,
            caixa: nova,
            grudar: true,
            desenhar: (_x, y) => {
              this.e.fonte("bold", 7.5);
              this.e.pdf.setTextColor(...corRotulo);
              this.e.pdf.setCharSpace(1.4);
              this.e.pdf.text(rotulo, x + PAD, y + PAD + 6);
              this.e.pdf.setCharSpace(0);
            },
          });
          if (b.tipo === "atividades") {
            this.texto(simples("Para pensar e conversar no encontro.", "italic"), x + PAD, largura - PAD * 2, { tam: 8.5, entre: 13, cor: COR.grafiteSuave }, { caixa: nova });
            this.espaco(4, nova);
          }
          this.blocos(b.blocos, x + PAD, largura - PAD * 2, nova);
          this.linhas.push({ h: PAD, caixa: nova });
          this.espaco(6);
          break;
        }
      }
    }
  }

  lista(itens: ItemLista[], numerada: boolean, inicio: number, x: number, largura: number, caixa?: Caixa, nivel = 0) {
    const RECUO = 16;
    const tipo: Tipo = { tam: TEXTO.tam, entre: TEXTO.entre, cor: COR.grafite };
    itens.forEach((it, i) => {
      const marca = it.marcar ? "" : numerada ? `${inicio + i}.` : nivel ? "–" : "•";
      const xt = x + RECUO;
      const inicioLinhas = this.linhas.length;
      this.texto(trechos(it.conteudo), xt, largura - RECUO, tipo, { antes: 3, caixa });
      const primeira = this.linhas[inicioLinhas];
      if (primeira) {
        const desenhar = primeira.desenhar!;
        primeira.desenhar = (lx, y) => {
          const { pdf } = this.e;
          if (it.marcar) {
            pdf.setDrawColor(...COR.grafiteSuave);
            pdf.setLineWidth(0.8);
            pdf.roundedRect(x + 1, y + 3.5, 8.5, 8.5, 1.5, 1.5, "S");
          } else {
            this.e.fonte(numerada ? "semi" : "bold", numerada ? 9.5 : 10.5);
            pdf.setTextColor(...(caixa?.tipo === "atividades" ? COR.laranjaEscuro : COR.marinho));
            pdf.text(marca, x + RECUO - 5, y + (TEXTO.entre - TEXTO.tam) / 2 + TEXTO.tam * 0.8, { align: "right" });
          }
          desenhar(lx, y);
        };
      }
      if (it.subitens.length) this.lista(it.subitens, it.subNumerada, 1, xt, largura - RECUO, caixa, nivel + 1);
    });
  }

  tabela(cabecalho: Inline[][], corpo: Inline[][][], x: number, largura: number, caixa?: Caixa) {
    const PAD = 6;
    const tipoCab: Tipo = { tam: 7.5, entre: 10.5, cor: COR.creme, estilo: "bold" };
    const tipoCel: Tipo = { tam: 8.5, entre: 12, cor: COR.grafite };
    const n = Math.max(cabecalho.length, ...corpo.map((l) => l.length));
    // largura natural de cada coluna (limitada), depois ajustada à largura disponível
    // mínimo: a maior palavra da coluna inteira (nunca parte uma palavra); o que sobra é dividido
    // na proporção do texto de cada coluna
    const medidas = Array.from({ length: n }, (_, c) => {
      const textos = ([cabecalho[c], ...corpo.map((l) => l[c])].filter(Boolean) as Inline[][]).map((t) =>
        trechos(t).map((p) => p.texto).join("")
      );
      const estilo: Estilo = c === 0 ? "semi" : "normal";
      const maior = Math.max(0, ...textos.map((t) => this.e.largura(t, estilo, 8.5)));
      // textos curtos ("Aula 04", "Lc 6:12") não quebram; nos longos, o mínimo é a maior palavra
      const palavra = Math.max(
        0,
        ...textos.flatMap((t) => (t.length <= 12 ? [this.e.largura(t, estilo, 8.5)] : t.split(/\s+/).map((w) => this.e.largura(w, estilo, 8.5))))
      );
      const minimo = Math.min(palavra + PAD * 2 + 1, largura / 2);
      return { minimo, natural: Math.max(minimo, Math.min(maior + PAD * 2, 300)) };
    });
    const somaMin = medidas.reduce((a, m) => a + m.minimo, 0);
    const extra = medidas.reduce((a, m) => a + (m.natural - m.minimo), 0);
    const sobra = Math.max(0, largura - somaMin);
    const larguras =
      somaMin >= largura
        ? medidas.map((m) => (m.minimo / somaMin) * largura)
        : medidas.map((m) => m.minimo + (extra ? ((m.natural - m.minimo) / extra) * sobra : sobra / n));

    const linhaTabela = (celulas: Inline[][], tipo: Tipo, fundo: Rgb | null): Linha => {
      // 1ª coluna do corpo em seminegrito (é o "nome" da linha)
      const tipoDa = (c: number): Tipo => (c === 0 && tipo !== tipoCab ? { ...tipo, estilo: "semi" } : tipo);
      const quebradas = larguras.map((w, c) => this.e.quebrar(trechos(celulas[c] || []), w - PAD * 2, tipoDa(c)));
      const h = Math.max(...quebradas.map((q) => q.length)) * tipo.entre + PAD * 2;
      return {
        h,
        caixa,
        desenhar: (_x, y) => {
          const { pdf } = this.e;
          if (fundo) {
            pdf.setFillColor(...fundo);
            pdf.rect(x, y, largura, h, "F");
          }
          pdf.setDrawColor(...mistura(COR.grafite, COR.creme, 0.15));
          pdf.setLineWidth(0.5);
          pdf.line(x, y + h, x + largura, y + h);
          let cx = x;
          quebradas.forEach((linhas, c) => {
            linhas.forEach((l, i) => this.e.desenharLinha(l, cx + PAD, y + PAD + i * tipo.entre, tipoDa(c)));
            cx += larguras[c];
          });
        },
      };
    };

    const cab = linhaTabela(cabecalho, tipoCab, COR.marinho);
    this.espaco(10, caixa);
    this.linhas.push({ ...cab, grudar: true });
    corpo.forEach((l, i) => this.linhas.push({ ...linhaTabela(l, tipoCel, i % 2 ? FUNDO_LISTRA : null), cabecalho: cab }));
    this.espaco(10, caixa);
  }
}

// ------------------------------------------------------------------ desenho das páginas
const separarRotulo = (rotulo: string): [string, string] => {
  const m = rotulo.match(/^(.{1,30}?)\s*[·•|–—-]\s+(.+)$/);
  return m ? [m[1].trim(), m[2].trim()] : ["", rotulo.trim()];
};

const semTeste = (t: string) => t.replace(/^\[TESTE\]\s*/, "");

/** Fundos das caixas em cada página (desenhados antes do texto) */
function desenharFundos(e: Escritor, posicoes: Posicao[], pagina: number) {
  const grupos = new Map<Caixa, { y0: number; y1: number }>();
  for (const p of posicoes) {
    if (p.pagina !== pagina || !p.linha.caixa) continue;
    const g = grupos.get(p.linha.caixa);
    const y1 = p.y + p.linha.h;
    if (!g) grupos.set(p.linha.caixa, { y0: p.y, y1 });
    else {
      g.y0 = Math.min(g.y0, p.y);
      g.y1 = Math.max(g.y1, y1);
    }
  }
  // caixas de fora primeiro (resumo/atividades), citações por cima
  const ordem = [...grupos.entries()].sort(([a], [b]) => Number(a.tipo === "citacao") - Number(b.tipo === "citacao"));
  for (const [c, { y0, y1 }] of ordem) {
    const { pdf } = e;
    if (c.tipo === "citacao") {
      pdf.setFillColor(...FUNDO_CITACAO);
      pdf.rect(c.x, y0, c.largura, y1 - y0, "F");
      pdf.setFillColor(...COR.azul);
      pdf.rect(c.x, y0, 3, y1 - y0, "F");
    } else {
      pdf.setFillColor(...(c.tipo === "resumo" ? FUNDO_RESUMO : FUNDO_ATIVIDADES));
      pdf.roundedRect(c.x, y0, c.largura, y1 - y0, 8, 8, "F");
      pdf.setFillColor(...(c.tipo === "resumo" ? COR.marinho : COR.laranja));
      pdf.rect(c.x, y0 + 8, 3, Math.max(0, y1 - y0 - 16), "F");
    }
  }
}

function fundoDaPagina(pdf: jsPDF) {
  pdf.setFillColor(...COR.creme);
  pdf.rect(0, 0, PAG.largura, PAG.altura, "F");
}

/** Cabeçalho e rodapé finos das páginas de conteúdo */
function moldura(e: Escritor, titulo: string, aula: string, pagina: number, total: number) {
  const { pdf } = e;
  const cinza = COR.grafiteSuave;
  e.fonte("semi", 6.8);
  pdf.setTextColor(...COR.marinho);
  pdf.setCharSpace(1.1);
  pdf.text("CASA DOS DISCÍPULOS", MARGEM_X, 34);
  const larguraMarca = pdf.getTextWidth("CASA DOS DISCÍPULOS") + 19 * 1.1;
  pdf.setCharSpace(0);
  e.fonte("normal", 7.2);
  pdf.setTextColor(...cinza);
  const resto = pdf.splitTextToSize(`Escola de Discípulos · ${titulo}`, LARGURA - larguraMarca - 12)[0] as string;
  pdf.text(resto, PAG.largura - MARGEM_X, 34, { align: "right" });
  pdf.setDrawColor(...COR.azul);
  pdf.setLineWidth(0.6);
  pdf.line(MARGEM_X, 41, PAG.largura - MARGEM_X, 41);

  pdf.setDrawColor(...mistura(COR.grafite, COR.creme, 0.12));
  pdf.line(MARGEM_X, PAG.altura - 36, PAG.largura - MARGEM_X, PAG.altura - 36);
  e.fonte("normal", 7.2);
  pdf.setTextColor(...cinza);
  if (aula) pdf.text(pdf.splitTextToSize(aula, LARGURA - 90)[0] as string, MARGEM_X, PAG.altura - 24);
  e.fonte("semi", 7.2);
  pdf.setTextColor(...COR.marinho);
  pdf.text(`${pagina} / ${total}`, PAG.largura - MARGEM_X, PAG.altura - 24, { align: "right" });
}

async function capa(e: Escritor, dados: DadosPdfModulo, sumario: { numero: string; titulo: string; pagina: number }[]) {
  const { pdf } = e;
  fundoDaPagina(pdf);
  const ALTURA_FAIXA = 330;
  pdf.setFillColor(...COR.marinho);
  pdf.rect(0, 0, PAG.largura, ALTURA_FAIXA, "F");

  // símbolo grande e discreto à direita, dentro da faixa (como no Portal)
  await marcaDagua(pdf, PAG.largura - 250, 40, 250);

  await desenharSimbolo(pdf, MARGEM_X, 52, 34, [20, 78, 145]);
  e.fonte("semi", 7.5);
  pdf.setTextColor(...COR.creme);
  pdf.setCharSpace(1.5);
  pdf.text("CASA DOS DISCÍPULOS", MARGEM_X + 44, 73);
  pdf.setCharSpace(0);

  pdf.setFillColor(...COR.laranja);
  pdf.circle(MARGEM_X + 3, 145, 3, "F");
  e.fonte("bold", 8);
  pdf.setTextColor(...COR.azul);
  pdf.setCharSpace(1.8);
  pdf.text("ESCOLA DE DISCÍPULOS", MARGEM_X + 12, 148);
  pdf.setCharSpace(0);

  e.titulo(36);
  const linhasTitulo = (pdf.splitTextToSize(semTeste(dados.titulo).toUpperCase(), 400) as string[]).slice(0, 3);
  pdf.setTextColor(...COR.creme);
  linhasTitulo.forEach((t, i) => pdf.text(t, MARGEM_X, 194 + i * 40));
  let y = 194 + (linhasTitulo.length - 1) * 40 + 26;
  if (dados.descricao) {
    e.fonte("normal", 10.5);
    pdf.setTextColor(...mistura(COR.creme, COR.marinho, 0.82));
    const desc = (pdf.splitTextToSize(dados.descricao, 380) as string[]).slice(0, Math.max(1, Math.floor((ALTURA_FAIXA - 24 - y) / 15)));
    desc.forEach((t, i) => pdf.text(t, MARGEM_X, y + i * 15));
  }

  // sumário
  y = ALTURA_FAIXA + 48;
  e.fonte("bold", 13);
  pdf.setTextColor(...COR.marinho);
  pdf.text("Neste módulo", MARGEM_X, y);
  pdf.setFillColor(...COR.laranja);
  pdf.rect(MARGEM_X, y + 8, 28, 2.6, "F");
  y += 26;
  const linhaH = Math.min(30, (PAG.altura - 70 - y) / Math.max(1, sumario.length));
  sumario.forEach((s) => {
    const meio = y + linhaH / 2;
    if (s.numero) {
      e.fonte("bold", 7.2);
      pdf.setTextColor(...COR.laranjaEscuro);
      pdf.setCharSpace(1);
      pdf.text(s.numero.toUpperCase(), MARGEM_X, meio + 2.5);
      pdf.setCharSpace(0);
    }
    e.fonte("normal", 10.5);
    pdf.setTextColor(...COR.grafite);
    const xt = MARGEM_X + 76;
    const partesTitulo = pdf.splitTextToSize(s.titulo, LARGURA - 76 - 40) as string[];
    let titulo = partesTitulo[0];
    if (partesTitulo.length > 1) {
      while (titulo.length > 1 && pdf.getTextWidth(`${titulo}…`) > LARGURA - 76 - 40) titulo = titulo.slice(0, -1);
      titulo = `${titulo.replace(/[\s,;:—–-]+$/, "")}…`;
    }
    pdf.text(titulo, xt, meio + 3.5);
    e.fonte("semi", 10);
    pdf.setTextColor(...COR.marinho);
    pdf.text(String(s.pagina), PAG.largura - MARGEM_X, meio + 3.5, { align: "right" });
    pdf.setDrawColor(...mistura(COR.grafite, COR.creme, 0.1));
    pdf.setLineWidth(0.5);
    pdf.line(MARGEM_X, y + linhaH, PAG.largura - MARGEM_X, y + linhaH);
    pdf.link(MARGEM_X, y, LARGURA, linhaH, { pageNumber: s.pagina });
    y += linhaH;
  });

  e.fonte("normal", 7.5);
  pdf.setTextColor(...COR.grafiteSuave);
  pdf.text(`Gerado em ${dataDeHoje()} · casadosdiscipulos.com.br`, MARGEM_X, PAG.altura - 28);
}

/** Gera e baixa o PDF do módulo (com { blob: true }, devolve o arquivo em vez de baixar) */
export async function gerarPdfModulo(dados: DadosPdfModulo, opcoes: { blob?: boolean } = {}): Promise<Blob | void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "a4", orientation: "portrait", compress: true });
  const marca = await usarFontesDaMarca(pdf);
  const e = new Escritor(pdf, marca);
  const m = new Montador(e);

  const partes = dados.partes.filter((p) => String(p.conteudo ?? "").trim());
  const nomes: string[] = [];
  partes.forEach((p, i) => {
    const tipo = p.tipo.toLowerCase();
    const [numero, titulo] = separarRotulo(p.titulo || `Parte ${i + 1}`);
    nomes.push(titulo);
    const longo = (tipo === "texto" || tipo === "textarea") && p.conteudo.length > 600;
    if (longo || i === 0) m.abrirAula(numero, titulo, i);
    else {
      m.texto(simples(p.titulo || titulo), MARGEM_X, LARGURA, { tam: 13.5, entre: 19, cor: COR.marinho, estilo: "bold" }, { antes: 18, grudar: true, parte: i });
      m.espaco(4);
    }
    if (tipo === "texto" || tipo === "textarea") {
      m.blocos(lerTextoFormatado(p.conteudo), MARGEM_X, LARGURA);
    } else {
      const rotulo = tipo === "video" ? "Vídeo" : tipo === "upload" ? "Arquivo" : tipo === "link" ? "Link" : "Conteúdo";
      const valor = String(p.conteudo);
      const url = /^https?:\/\//i.test(valor) ? valor : tipo === "upload" ? `${window.location.origin}${valor.startsWith("/") ? "" : "/"}${valor}` : "";
      m.texto(
        [{ texto: `${rotulo}: `, estilo: "semi" }, url ? { texto: url, estilo: "normal", link: url } : { texto: valor, estilo: "normal" }],
        MARGEM_X,
        LARGURA,
        { tam: TEXTO.tam, entre: TEXTO.entre, cor: COR.grafite },
        { antes: 6 }
      );
    }
  });

  // página 1 é a capa: o conteúdo começa na 2
  const posicoes = paginarLinhas(m.linhas);
  const paginasConteudo = Math.max(1, ...posicoes.map((p) => p.pagina + 1));
  const total = paginasConteudo + 1;
  const inicioDaParte = new Map<number, number>();
  for (const p of posicoes) if (p.linha.parte !== undefined && !inicioDaParte.has(p.linha.parte)) inicioDaParte.set(p.linha.parte, p.pagina + 2);

  // aula de cada página (para o rodapé)
  const aulaDaPagina: string[] = [];
  let aulaAtual = "";
  for (const p of posicoes) {
    if (p.linha.parte !== undefined) aulaAtual = partes[p.linha.parte]?.titulo || "";
    aulaDaPagina[p.pagina] ??= aulaAtual;
  }

  for (let pg = 0; pg < paginasConteudo; pg++) {
    pdf.addPage();
    fundoDaPagina(pdf);
    desenharFundos(e, posicoes, pg);
    for (const p of posicoes) if (p.pagina === pg) p.linha.desenhar?.(MARGEM_X, p.y);
    moldura(e, semTeste(dados.titulo), aulaDaPagina[pg] || "", pg + 2, total);
  }

  pdf.setPage(1);
  await capa(
    e,
    dados,
    partes.map((p, i) => {
      const [numero] = separarRotulo(p.titulo || "");
      return { numero, titulo: nomes[i], pagina: inicioDaParte.get(i) ?? 2 };
    })
  );

  pdf.setProperties({ title: semTeste(dados.titulo), subject: "Escola de Discípulos", creator: "Casa dos Discípulos" });
  if (opcoes.blob) return pdf.output("blob");
  pdf.save(nomeArquivoPdf(semTeste(dados.titulo)));
}
