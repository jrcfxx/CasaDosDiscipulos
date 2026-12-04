/**
 * Motor dos PDFs de relatório da Casa (escala, minhas escalas, relatório de formulário, staff):
 * papel branco pronto para imprimir, texto de verdade (nítido, selecionável e leve) e a identidade
 * da Casa no cabeçalho. Desenha de cima para baixo com um cursor; quebra a página sozinho, repete o
 * cabeçalho das tabelas e nunca deixa um título sozinho no pé da página.
 */
import type { jsPDF } from "jspdf";
import { COR, FONTE, type Rgb, dataDeHoje, desenharSimbolo, nomeArquivoPdf, usarFontesDaMarca } from "./pdfMarca";

export type Estilo = "normal" | "bold" | "italic" | "semi";

export interface Segmento {
  t: string;
  estilo?: Estilo;
  cor?: Rgb;
}

/** Texto simples ("\n" quebra a linha) ou trechos com estilo/cor */
export type Conteudo = string | Segmento[];

/** Mistura duas cores (t = quanto da primeira) */
export function mistura(a: Rgb, b: Rgb, t: number): Rgb {
  return [0, 1, 2].map((i) => Math.round(a[i] * t + b[i] * (1 - t))) as unknown as Rgb;
}

const BRANCO: Rgb = [255, 255, 255];
/** Tons usados nas tabelas e caixas */
export const TOM = {
  texto: COR.grafite,
  suave: COR.grafiteSuave,
  fraco: [150, 156, 156] as Rgb,
  linha: [222, 226, 230] as Rgb,
  listra: mistura(COR.azul, BRANCO, 0.16),
  faixa: mistura(COR.azul, BRANCO, 0.42),
  caixa: mistura(COR.azul, BRANCO, 0.22),
  alerta: COR.laranjaEscuro,
  ok: [38, 122, 76] as Rgb,
  erro: [178, 58, 46] as Rgb,
  branco: BRANCO,
};

const A4 = { curto: 595.28, longo: 841.89 };
const MARGEM_X = 32;
const TOPO_CONTEUDO = 50;
const BASE_CONTEUDO = 30;

/** Nome curto para tabelas: primeiro e último nome ("Felipe Henrique Marçal S. Gonçalves" → "Felipe Gonçalves") */
export function nomeCurto(nome: string): string {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (partes.length <= 2) return partes.join(" ");
  const ultimo = [...partes].reverse().find((p) => p.length > 2 && !/^(d[aeo]s?|e)$/i.test(p)) || partes[partes.length - 1];
  return `${partes[0]} ${ultimo}`;
}

const segmentos = (c: Conteudo, estilo: Estilo = "normal", cor?: Rgb): Segmento[] =>
  typeof c === "string" ? [{ t: c, estilo, cor }] : c.map((s) => ({ estilo, cor, ...s }));

interface Pedaco {
  t: string;
  estilo: Estilo;
  cor?: Rgb;
  w: number;
}

export interface ColunaTabela {
  titulo: string;
  alinhar?: "left" | "center" | "right";
  /** Largura fixa em pt */
  largura?: number;
  /** Largura máxima natural em pt (texto longo quebra em linhas) */
  max?: number;
}

export interface CelulaTabela {
  conteudo: Conteudo;
  fundo?: Rgb;
  alinhar?: "left" | "center" | "right";
  /** Texto pequeno embaixo (ex.: "faltam 2") */
  nota?: Segmento;
  /** Símbolo no lugar do texto */
  marca?: "ok" | "falta" | "ponto" | "nada";
}

export type ItemCelula = Conteudo | CelulaTabela;

export interface LinhaTabela {
  celulas: ItemCelula[];
  /** Linha de faixa (ex.: "JANEIRO 2027") que ocupa a largura toda */
  faixa?: string;
}

export interface OpcoesTabela {
  colunas: ColunaTabela[];
  linhas: LinhaTabela[];
  tam?: number;
  /** Listras alternadas */
  zebra?: boolean;
  /** Largura total (padrão: a da página) */
  largura?: number;
  /** Altura mínima que precisa caber junto com o cabeçalho (ex.: título da seção acima) */
  reservaAntes?: number;
}

const ehCelula = (c: ItemCelula): c is CelulaTabela => typeof c === "object" && !Array.isArray(c) && c !== null && "conteudo" in c;

/**
 * Larguras das colunas: cada uma recebe pelo menos a maior palavra (nunca parte um nome) e o que
 * sobra vai na proporção do texto que ela tem. Se nem o mínimo cabe, encolhe tudo por igual.
 */
export function distribuirLarguras(medidas: { minimo: number; natural: number; fixa?: number }[], total: number): number[] {
  const fixas = medidas.reduce((s, m) => s + (m.fixa ?? 0), 0);
  const livres = medidas.filter((m) => m.fixa == null);
  const disponivel = Math.max(0, total - fixas);
  const somaMin = livres.reduce((s, m) => s + m.minimo, 0);
  const somaNat = livres.reduce((s, m) => s + m.natural, 0);
  return medidas.map((m) => {
    if (m.fixa != null) return m.fixa;
    if (somaMin >= disponivel) return (m.minimo / Math.max(1, somaMin)) * disponivel;
    if (somaNat <= disponivel) return m.natural + (disponivel - somaNat) * (m.natural / Math.max(1, somaNat));
    const extra = somaNat - somaMin;
    return m.minimo + (extra ? ((m.natural - m.minimo) / extra) * (disponivel - somaMin) : (disponivel - somaMin) / livres.length);
  });
}

export class DocumentoPdf {
  readonly largura: number;
  readonly altura: number;
  readonly x0 = MARGEM_X;
  readonly util: number;
  readonly base: number;
  y = TOPO_CONTEUDO;

  private constructor(
    readonly pdf: jsPDF,
    readonly marca: boolean,
    readonly titulo: string,
    readonly paisagem: boolean
  ) {
    this.largura = pdf.internal.pageSize.getWidth();
    this.altura = pdf.internal.pageSize.getHeight();
    this.util = this.largura - MARGEM_X * 2;
    this.base = this.altura - BASE_CONTEUDO - 14;
  }

  static async criar(opcoes: { titulo: string; subtitulo?: string; paisagem?: boolean }): Promise<DocumentoPdf> {
    const { jsPDF } = await import("jspdf");
    const paisagem = !!opcoes.paisagem;
    const pdf = new jsPDF({ unit: "pt", format: "a4", orientation: paisagem ? "landscape" : "portrait", compress: true });
    const marca = await usarFontesDaMarca(pdf);
    const doc = new DocumentoPdf(pdf, marca, opcoes.titulo, paisagem);
    doc.abertura(opcoes.titulo, opcoes.subtitulo);
    return doc;
  }

  // ------------------------------------------------------------ texto
  fonte(estilo: Estilo, tam: number) {
    const { pdf } = this;
    if (!this.marca) pdf.setFont("helvetica", estilo === "semi" ? "bold" : estilo);
    else if (estilo === "semi") pdf.setFont(FONTE.semi, "normal");
    else pdf.setFont(FONTE.texto, estilo);
    pdf.setFontSize(tam);
  }

  fonteTitulo(tam: number) {
    if (this.marca) this.pdf.setFont(FONTE.titulo, "normal");
    else this.pdf.setFont("helvetica", "bold");
    this.pdf.setFontSize(tam);
  }

  medir(texto: string, estilo: Estilo, tam: number): number {
    this.fonte(estilo, tam);
    return this.pdf.getTextWidth(texto);
  }

  /** Quebra o conteúdo em linhas que cabem na largura ("\n" força a quebra) */
  quebrar(c: Conteudo, largura: number, tam: number, estilo: Estilo = "normal", cor?: Rgb): Pedaco[][] {
    const linhas: Pedaco[][] = [[]];
    let usada = 0;
    const nova = () => {
      const l = linhas[linhas.length - 1];
      while (l.length && !l[l.length - 1].t.trim()) l.pop();
      linhas.push([]);
      usada = 0;
    };
    for (const s of segmentos(c, estilo, cor)) {
      const est = s.estilo ?? estilo;
      const partes = String(s.t).split(/(\n| )/);
      for (const p of partes) {
        if (!p) continue;
        if (p === "\n") {
          nova();
          continue;
        }
        const atual = linhas[linhas.length - 1];
        if (p === " " && !atual.length) continue;
        let w = this.medir(p, est, tam);
        if (p !== " " && usada > 0 && usada + w > largura + 0.01) nova();
        if (p === " " && usada + w > largura) continue;
        let resto = p;
        // palavra maior que a linha (e-mail, endereço): corta em pedaços
        while (w > largura && resto.length > 1) {
          let n = resto.length - 1;
          while (n > 1 && this.medir(resto.slice(0, n), est, tam) > largura - usada) n--;
          const pedaco = resto.slice(0, n);
          linhas[linhas.length - 1].push({ t: pedaco, estilo: est, cor: s.cor, w: this.medir(pedaco, est, tam) });
          nova();
          resto = resto.slice(n);
          w = this.medir(resto, est, tam);
        }
        linhas[linhas.length - 1].push({ t: resto, estilo: est, cor: s.cor, w });
        usada += w;
      }
    }
    const ultima = linhas[linhas.length - 1];
    while (ultima.length && !ultima[ultima.length - 1].t.trim()) ultima.pop();
    return linhas.length > 1 && !linhas[linhas.length - 1].length ? linhas.slice(0, -1) : linhas;
  }

  /** Desenha linhas já quebradas; y = topo do bloco. Devolve a altura usada. */
  escrever(
    linhas: Pedaco[][],
    x: number,
    y: number,
    tam: number,
    entre: number,
    opcoes: { cor?: Rgb; alinhar?: "left" | "center" | "right"; largura?: number } = {}
  ): number {
    const { pdf } = this;
    linhas.forEach((linha, i) => {
      const total = linha.reduce((s, p) => s + p.w, 0);
      let cx = x;
      if (opcoes.alinhar === "center") cx = x + ((opcoes.largura ?? 0) - total) / 2;
      else if (opcoes.alinhar === "right") cx = x + (opcoes.largura ?? 0) - total;
      const baseLinha = y + i * entre + (entre - tam) / 2 + tam * 0.8;
      for (const p of linha) {
        this.fonte(p.estilo, tam);
        pdf.setTextColor(...(p.cor ?? opcoes.cor ?? TOM.texto));
        pdf.text(p.t, cx, baseLinha);
        cx += p.w;
      }
    });
    return linhas.length * entre;
  }

  /** Corta o texto numa linha só, com reticências */
  caber(texto: string, largura: number, estilo: Estilo, tam: number): string {
    if (this.medir(texto, estilo, tam) <= largura) return texto;
    let n = texto.length;
    while (n > 1 && this.medir(`${texto.slice(0, n).trimEnd()}…`, estilo, tam) > largura) n--;
    return `${texto.slice(0, n).trimEnd()}…`;
  }

  // ------------------------------------------------------------ página
  /** Cabeçalho grande só na 1ª página: título e subtítulo */
  private abertura(titulo: string, subtitulo?: string) {
    const { pdf } = this;
    this.fonteTitulo(22);
    pdf.setTextColor(...COR.marinho);
    const linhas = (pdf.splitTextToSize(titulo.toUpperCase(), this.util) as string[]).slice(0, 2);
    let y = TOPO_CONTEUDO + 4;
    linhas.forEach((l) => {
      this.fonteTitulo(22);
      pdf.setTextColor(...COR.marinho);
      pdf.text(l, this.x0, y + 20);
      y += 26;
    });
    pdf.setFillColor(...COR.laranja);
    pdf.rect(this.x0, y + 2, 30, 2.6, "F");
    y += 10;
    if (subtitulo) {
      const q = this.quebrar(subtitulo, this.util, 9);
      y += 4 + this.escrever(q, this.x0, y + 4, 9, 13, { cor: TOM.suave });
    }
    this.y = y + 12;
  }

  get restante(): number {
    return this.base - this.y;
  }

  novaPagina() {
    this.pdf.addPage();
    this.y = TOPO_CONTEUDO;
  }

  /** Garante a altura; se não couber, passa para a próxima página. Devolve true se trocou. */
  garantir(h: number): boolean {
    if (this.y + h > this.base && this.y > TOPO_CONTEUDO + 1) {
      this.novaPagina();
      return true;
    }
    return false;
  }

  espaco(h: number) {
    if (this.y > TOPO_CONTEUDO + 1) this.y += h;
  }

  // ------------------------------------------------------------ blocos
  /** Título de seção (fica junto com pelo menos `junto` pt do que vem depois) */
  secao(texto: string, opcoes: { detalhe?: string; junto?: number; cor?: Rgb } = {}) {
    const h = 22;
    this.espaco(10);
    this.garantir(h + (opcoes.junto ?? 40));
    const { pdf } = this;
    this.fonte("bold", 11.5);
    pdf.setTextColor(...(opcoes.cor ?? COR.marinho));
    const titulo = this.caber(texto, this.util * 0.7, "bold", 11.5);
    pdf.text(titulo, this.x0 + 10, this.y + 13);
    pdf.setFillColor(...COR.laranja);
    pdf.rect(this.x0, this.y + 7.5, 5.5, 2.6, "F");
    if (opcoes.detalhe) {
      const w = this.medir(titulo, "bold", 11.5);
      this.fonte("normal", 8.5);
      pdf.setTextColor(...TOM.suave);
      pdf.text(this.caber(opcoes.detalhe, this.util - w - 24, "normal", 8.5), this.x0 + 10 + w + 8, this.y + 13);
    }
    this.y += h;
  }

  paragrafo(c: Conteudo, opcoes: { tam?: number; cor?: Rgb; estilo?: Estilo; x?: number; largura?: number } = {}) {
    const tam = opcoes.tam ?? 9;
    const entre = tam * 1.45;
    const x = opcoes.x ?? this.x0;
    const linhas = this.quebrar(c, opcoes.largura ?? this.util, tam, opcoes.estilo ?? "normal", opcoes.cor);
    for (const l of linhas) {
      this.garantir(entre);
      this.y += this.escrever([l], x, this.y, tam, entre, { cor: opcoes.cor });
    }
  }

  /** Números em destaque lado a lado (resumo do relatório) */
  indicadores(itens: { valor: string; rotulo: string; detalhe?: string; alerta?: boolean }[]) {
    if (!itens.length) return;
    const vao = 8;
    const w = (this.util - vao * (itens.length - 1)) / itens.length;
    const tamRot = 8;
    const alturas = itens.map((i) => {
      const r = this.quebrar(i.rotulo, w - 20, tamRot, "semi").length;
      const d = i.detalhe ? this.quebrar(i.detalhe, w - 20, 7.2).length : 0;
      return 12 + 22 + r * 11 + d * 10 + 10;
    });
    const h = Math.max(...alturas);
    this.garantir(h);
    const { pdf } = this;
    itens.forEach((it, k) => {
      const x = this.x0 + k * (w + vao);
      pdf.setFillColor(...TOM.caixa);
      pdf.roundedRect(x, this.y, w, h, 6, 6, "F");
      pdf.setFillColor(...(it.alerta ? COR.laranja : COR.marinho));
      pdf.rect(x, this.y + 8, 2.6, h - 16, "F");
      this.fonteTitulo(19);
      pdf.setTextColor(...(it.alerta ? TOM.alerta : COR.marinho));
      pdf.text(it.valor, x + 12, this.y + 30);
      let y = this.y + 36;
      y += this.escrever(this.quebrar(it.rotulo, w - 20, tamRot, "semi"), x + 12, y, tamRot, 11, { cor: TOM.texto });
      if (it.detalhe) this.escrever(this.quebrar(it.detalhe, w - 20, 7.2), x + 12, y, 7.2, 10, { cor: TOM.suave });
    });
    this.y += h;
  }

  /** Legenda curta (símbolos e significados) numa linha */
  legenda(itens: { marca?: CelulaTabela["marca"]; texto: string; exemplo?: Segmento }[]) {
    this.garantir(16);
    let x = this.x0;
    const y = this.y + 4;
    for (const it of itens) {
      if (it.marca) {
        this.desenharMarca(it.marca, x + 5, y + 5);
        x += 14;
      } else if (it.exemplo) {
        const w = this.medir(it.exemplo.t, it.exemplo.estilo ?? "normal", 7.5);
        this.escrever([[{ t: it.exemplo.t, estilo: it.exemplo.estilo ?? "normal", cor: it.exemplo.cor, w }]], x, y, 7.5, 10);
        x += w + 5;
      }
      const w = this.medir(it.texto, "normal", 7.5);
      this.escrever([[{ t: it.texto, estilo: "normal", w }]], x, y, 7.5, 10, { cor: TOM.suave });
      x += w + 16;
    }
    this.y += 18;
  }

  private desenharMarca(marca: NonNullable<CelulaTabela["marca"]>, cx: number, cy: number) {
    const { pdf } = this;
    if (marca === "nada") return;
    if (marca === "ponto") {
      pdf.setFillColor(...TOM.fraco);
      pdf.circle(cx, cy, 1.4, "F");
      return;
    }
    const cor = marca === "ok" ? TOM.ok : TOM.erro;
    pdf.setFillColor(...mistura(cor, BRANCO, 0.14));
    pdf.roundedRect(cx - 5.5, cy - 5.5, 11, 11, 2.5, 2.5, "F");
    pdf.setDrawColor(...cor);
    pdf.setLineWidth(1.1);
    if (marca === "ok") {
      pdf.line(cx - 2.8, cy + 0.2, cx - 0.8, cy + 2.3);
      pdf.line(cx - 0.8, cy + 2.3, cx + 3, cy - 2.2);
    } else {
      pdf.line(cx - 2.3, cy - 2.3, cx + 2.3, cy + 2.3);
      pdf.line(cx + 2.3, cy - 2.3, cx - 2.3, cy + 2.3);
    }
  }

  /** Tabela com cabeçalho repetido a cada página e linhas que nunca se partem */
  tabela(op: OpcoesTabela) {
    const tam = op.tam ?? 8;
    const entre = tam * 1.38;
    const PAD_X = 5;
    const PAD_Y = 4;
    const largura = op.largura ?? this.util;
    const tamCab = Math.max(6.5, tam - 1);
    const { pdf } = this;

    // larguras
    const medidas = op.colunas.map((col, c) => {
      if (col.largura != null) return { minimo: col.largura, natural: col.largura, fixa: col.largura };
      let natural = this.medir(col.titulo.toUpperCase(), "bold", tamCab) + PAD_X * 2 + 2;
      let minimo = Math.max(...col.titulo.toUpperCase().split(/\s+/).map((p) => this.medir(p, "bold", tamCab))) + PAD_X * 2 + 2;
      for (const l of op.linhas) {
        if (l.faixa) continue;
        const item = l.celulas[c];
        if (item == null) continue;
        const cel = ehCelula(item) ? item : { conteudo: item };
        if (cel.marca) {
          minimo = Math.max(minimo, 16 + PAD_X * 2);
          continue;
        }
        for (const linha of String(segmentos(cel.conteudo).map((s) => s.t).join("")).split("\n")) {
          natural = Math.max(natural, this.medir(linha, "normal", tam) + PAD_X * 2 + 1);
          for (const palavra of linha.split(/\s+/)) minimo = Math.max(minimo, this.medir(palavra, "semi", tam) + PAD_X * 2 + 1);
        }
      }
      const max = col.max ?? largura * 0.45;
      return { minimo: Math.min(minimo, max), natural: Math.min(Math.max(natural, minimo), max) };
    });
    const larguras = distribuirLarguras(medidas, largura);

    const linhaCab = larguras.map((w, c) => this.quebrar(op.colunas[c].titulo.toUpperCase(), w - PAD_X * 2, tamCab, "bold"));
    const hCab = Math.max(...linhaCab.map((l) => l.length)) * (tamCab * 1.3) + PAD_Y * 2 + 2;
    const desenharCab = () => {
      pdf.setFillColor(...COR.marinho);
      pdf.rect(this.x0, this.y, largura, hCab, "F");
      let x = this.x0;
      linhaCab.forEach((l, c) => {
        const alinhar = op.colunas[c].alinhar ?? "left";
        const yTexto = this.y + (hCab - l.length * tamCab * 1.3) / 2;
        this.escrever(l, x + PAD_X, yTexto, tamCab, tamCab * 1.3, { cor: TOM.branco, alinhar, largura: larguras[c] - PAD_X * 2 });
        x += larguras[c];
      });
      this.y += hCab;
    };

    const primeira = op.linhas[0];
    this.garantir((op.reservaAntes ?? 0) + hCab + (primeira ? Math.min(60, entre * 2 + PAD_Y * 2) : 0));
    desenharCab();

    let listra = false;
    for (const l of op.linhas) {
      if (l.faixa) {
        const h = 16;
        if (this.y + h + entre + PAD_Y * 2 > this.base) {
          this.novaPagina();
          desenharCab();
        }
        pdf.setFillColor(...TOM.faixa);
        pdf.rect(this.x0, this.y, largura, h, "F");
        this.fonte("bold", 7.5);
        pdf.setTextColor(...COR.marinho);
        pdf.setCharSpace(1);
        pdf.text(l.faixa.toUpperCase(), this.x0 + PAD_X, this.y + 10.8);
        pdf.setCharSpace(0);
        this.y += h;
        listra = false;
        continue;
      }
      const cels = larguras.map((w, c) => {
        const item = l.celulas[c] ?? "";
        const cel: CelulaTabela = ehCelula(item) ? item : { conteudo: item };
        const linhas = cel.marca ? [] : this.quebrar(cel.conteudo, w - PAD_X * 2, tam);
        const nota = cel.nota ? this.quebrar([cel.nota], w - PAD_X * 2, tam - 1.5) : [];
        const h = cel.marca ? 12 : linhas.length * entre + nota.length * (tam - 1.5) * 1.3;
        return { cel, linhas, nota, h };
      });
      const h = Math.max(entre, ...cels.map((c) => c.h)) + PAD_Y * 2;
      if (this.y + h > this.base) {
        this.novaPagina();
        desenharCab();
        listra = false;
      }
      if (op.zebra !== false && listra) {
        pdf.setFillColor(...TOM.listra);
        pdf.rect(this.x0, this.y, largura, h, "F");
      }
      let x = this.x0;
      cels.forEach(({ cel, linhas, nota, h: hc }, c) => {
        const w = larguras[c];
        if (cel.fundo) {
          pdf.setFillColor(...cel.fundo);
          pdf.rect(x, this.y, w, h, "F");
        }
        const alinhar = cel.alinhar ?? op.colunas[c].alinhar ?? "left";
        const yc = this.y + (h - hc) / 2;
        if (cel.marca) {
          const cx = alinhar === "left" ? x + PAD_X + 6 : alinhar === "right" ? x + w - PAD_X - 6 : x + w / 2;
          this.desenharMarca(cel.marca, cel.nota ? cx - 4 : cx, this.y + h / 2);
          if (cel.nota) {
            this.fonte(cel.nota.estilo ?? "bold", tam - 1);
            pdf.setTextColor(...(cel.nota.cor ?? TOM.texto));
            pdf.text(cel.nota.t, cx + 3.5, this.y + h / 2 + (tam - 1) * 0.35);
          }
        } else {
          const usado = this.escrever(linhas, x + PAD_X, yc, tam, entre, { alinhar, largura: w - PAD_X * 2 });
          if (nota.length) this.escrever(nota, x + PAD_X, yc + usado, tam - 1.5, (tam - 1.5) * 1.3, { alinhar, largura: w - PAD_X * 2 });
        }
        // divisória vertical discreta
        if (c > 0) {
          pdf.setDrawColor(...TOM.linha);
          pdf.setLineWidth(0.4);
          pdf.line(x, this.y, x, this.y + h);
        }
        x += w;
      });
      pdf.setDrawColor(...TOM.linha);
      pdf.setLineWidth(0.5);
      pdf.line(this.x0, this.y + h, this.x0 + largura, this.y + h);
      this.y += h;
      listra = !listra;
    }
  }

  // ------------------------------------------------------------ saída
  /** Cabeçalho e rodapé finos em todas as páginas */
  private async moldura() {
    const { pdf } = this;
    const total = pdf.getNumberOfPages();
    const data = dataDeHoje();
    for (let p = 1; p <= total; p++) {
      pdf.setPage(p);
      const yTopo = 20;
      await desenharSimbolo(pdf, this.x0, yTopo - 2, 14, COR.marinho);
      this.fonte("semi", 6.5);
      pdf.setTextColor(...COR.marinho);
      pdf.setCharSpace(1.2);
      pdf.text("CASA DOS DISCÍPULOS", this.x0 + 20, yTopo + 7.5);
      const wMarca = pdf.getTextWidth("CASA DOS DISCÍPULOS") + 19 * 1.2 + 20;
      pdf.setCharSpace(0);
      this.fonte("normal", 7);
      pdf.setTextColor(...TOM.suave);
      const wData = pdf.getTextWidth(data);
      pdf.text(data, this.largura - this.x0, yTopo + 7.5, { align: "right" });
      if (p > 1) {
        this.fonte("semi", 7.5);
        pdf.setTextColor(...COR.marinho);
        pdf.text(this.caber(this.titulo, this.util - wMarca - wData - 30, "semi", 7.5), this.largura - this.x0 - wData - 12, yTopo + 7.5, {
          align: "right",
        });
      }
      pdf.setDrawColor(...COR.azul);
      pdf.setLineWidth(0.6);
      pdf.line(this.x0, yTopo + 15, this.largura - this.x0, yTopo + 15);

      const yRodape = this.altura - BASE_CONTEUDO + 8;
      pdf.setDrawColor(...TOM.linha);
      pdf.setLineWidth(0.5);
      pdf.line(this.x0, yRodape - 10, this.largura - this.x0, yRodape - 10);
      this.fonte("normal", 6.8);
      pdf.setTextColor(...TOM.suave);
      pdf.text("casadosdiscipulos.com.br", this.x0, yRodape);
      this.fonte("semi", 6.8);
      pdf.setTextColor(...COR.marinho);
      pdf.text(`${p} / ${total}`, this.largura - this.x0, yRodape, { align: "right" });
    }
  }

  async gerar(opcoes: { nomeArquivo?: string; blob?: boolean } = {}): Promise<Blob | void> {
    await this.moldura();
    this.pdf.setProperties({ title: this.titulo, creator: "Casa dos Discípulos" });
    if (opcoes.blob) return this.pdf.output("blob");
    this.pdf.save(nomeArquivoPdf(opcoes.nomeArquivo ?? this.titulo));
  }
}

export { A4 };
