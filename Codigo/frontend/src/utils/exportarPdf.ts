/**
 * "Exportar PDF" das telas visuais (escala, mapa, organograma, relatórios): gera e baixa um
 * arquivo .pdf de verdade.
 *
 * Como funciona:
 *  1. aplica na página o layout limpo da impressão (as regras @media print do site: sem menus,
 *     botões e flutuantes) e "abre" as caixas que rolam de lado, para nada ser cortado nas laterais;
 *  2. fotografa o conteúdo (#main-content) com html-to-image (SVG: o próprio navegador desenha o
 *     texto, então a fonte da marca sai igual à tela);
 *  3. escolhe retrato ou paisagem e o tamanho que usam menos páginas com texto legível, e divide em
 *     páginas A4 só em alturas que não atravessam nenhum cartão, linha ou dia.
 * Antes da foto, o conteúdo é reorganizado na largura da folha (e não na largura da tela), para
 * o texto sair praticamente no tamanho real. Cabeçalho e rodapé são desenhados finos, com as
 * fontes da marca, para sobrar espaço para o conteúdo.
 * Um aviso cobre a tela enquanto isso. As bibliotecas só são baixadas no clique.
 */

import { COR, dataDeHoje, desenharSimbolo, usarFontesDaMarca, FONTE } from "./pdfMarca";

export interface OpcoesPdf {
  /** Orientação preferida em caso de empate (a escolha final é a que usa menos páginas) */
  paisagem?: boolean;
  /** Elemento a exportar (padrão: o conteúdo principal da página) */
  alvo?: HTMLElement | null;
  /** Recebe o arquivo em vez de baixar (usado para conferir o resultado) */
  aoGerar?: (arquivo: Blob) => void;
}

/** Blocos que não podem ser cortados no meio (só os mais internos contam; ver blocosFolha) */
const BLOCOS_INTEIROS = [
  "tr",
  "li",
  "h1",
  "h2",
  "h3",
  "p",
  "img",
  ".agenda-evento",
  ".agenda-dia__data",
  ".minha-card",
  ".semana-evento",
  ".semana-dia-header",
  ".mes-dia",
  ".mes-celula",
  ".rel-kpi",
  ".staff-org__cartao",
  ".staff-org__grupo-titulo",
  ".escala-area-card",
  ".resposta-item",
  ".quadro-slot",
].join(",");

/**
 * Grupos que ficam inteiros na mesma página sempre que cabem numa página: a semana, o dia da
 * agenda, o mês de "Minhas escalas", a tabela do relatório, a coluna do organograma...
 * (Se o grupo sozinho for maior que uma página, ele é dividido entre cartões/linhas.)
 */
const GRUPOS_JUNTOS = [
  ".semana-bloco",
  ".agenda-dia",
  ".minhas-grupo",
  ".rel-kpis",
  ".rel-tabela-wrap",
  ".staff-org__grupo",
  ".escala-area-card",
  ".resposta-item",
  ".mes-dia",
  ".quadro-area",
].join(",");

/** Margem da página em pontos (1 pt = 1/72 pol.) */
const MARGEM = 20;
/** A4 em pontos */
const A4 = { curto: 595.28, longo: 841.89 };
/** Não amplia além do tamanho real (1 px de tela = 0,75 pt) */
const ESCALA_MAX = 0.75;
/** Menor escala para encaixar tudo numa página só (texto de 14 px vira ~7,7 pt) */
const ESCALA_MIN_UMA_PAGINA = 0.55;
/** Escala com que o conteúdo é diagramado na folha (texto de 14 px vira ~10 pt) */
const ESCALA_ALVO = 0.72;

export function nomeArquivoPdf(nome: string): string {
  const limpo = nome.replace(/[<>:"/\\|?*]+/g, " ").replace(/\s+/g, " ").trim() || "documento";
  return `${limpo}.pdf`;
}

// ------------------------------------------------------------------ paginação (regras puras)

/**
 * Alturas onde dá para cortar a página sem partir nenhum bloco ao meio. Com colunas lado a lado
 * (organograma, semana), a borda de um cartão pode cair no meio de outro da coluna vizinha: só vale
 * um corte que não atravessa NENHUM bloco.
 */
export function cortesValidos(blocos: [number, number][], altura: number): number[] {
  const candidatos = new Set<number>([Math.round(altura)]);
  for (const [t, b] of blocos) {
    candidatos.add(Math.round(t));
    candidatos.add(Math.round(b));
  }
  return [...candidatos]
    .filter((y) => y > 0 && y <= altura)
    .filter((y) => !blocos.some(([t, b]) => t + 1 < y && y < b - 1))
    .sort((x, y) => x - y);
}

/** Melhor corte da página: o mais baixo que cabe, sem desperdiçar mais da metade da página */
export function escolherCorte(
  inicio: number,
  alturaPagina: number,
  cortes: number[],
  total: number,
  preenchimentoMinimo = 0.45
): number {
  const limite = inicio + alturaPagina;
  if (limite >= total) return total;
  let melhor = -1;
  for (const c of cortes) {
    if (c > inicio + alturaPagina * preenchimentoMinimo && c <= limite && c > melhor) melhor = c;
  }
  return melhor > 0 ? melhor : limite;
}

/**
 * Corte de cada página, em ordem de preferência:
 *  1. entre grupos inteiros (semana, dia...): aceita a página mais vazia para não partir o grupo;
 *  2. entre cartões/linhas (grupo maior que uma página);
 *  3. na altura máxima (nada melhor).
 */
export function escolherCorteEmCamadas(
  inicio: number,
  alturaPagina: number,
  cortesGrupos: number[],
  cortesFolhas: number[],
  total: number
): number {
  const limite = inicio + alturaPagina;
  if (limite >= total) return total;
  const porGrupo = escolherCorte(inicio, alturaPagina, cortesGrupos, total, 0.12);
  if (porGrupo < limite) return porGrupo;
  return escolherCorte(inicio, alturaPagina, cortesFolhas, total);
}

/** Fatias [início, fim) em px do conteúdo, uma por página */
export function paginar(
  altura: number,
  alturaPagina: number,
  cortes: number[],
  cortesGrupos: number[] = []
): [number, number][] {
  const fatias: [number, number][] = [];
  let inicio = 0;
  while (inicio < altura - 1 && fatias.length < 300) {
    const fim = cortesGrupos.length
      ? escolherCorteEmCamadas(inicio, alturaPagina, cortesGrupos, cortes, altura)
      : escolherCorte(inicio, alturaPagina, cortes, altura);
    fatias.push([inicio, fim]);
    inicio = fim;
  }
  return fatias;
}

/** Alturas (pt) do cabeçalho e do rodapé de cada página: uma linha fina cada */
export interface Moldura {
  cabecalho: number;
  rodape: number;
}

export const MOLDURA: Moldura = { cabecalho: 24, rodape: 12 };

/** Espaço entre cabeçalho/rodapé e o conteúdo, em pt */
const ESPACO_MOLDURA = 10;

/** Altura útil para o conteúdo, descontando margens, cabeçalho e rodapé */
export function alturaParaConteudo(alturaPagina: number, _larguraUtil: number, moldura?: Moldura): number {
  if (!moldura) return alturaPagina - MARGEM * 2;
  return alturaPagina - MARGEM * 2 - moldura.cabecalho - moldura.rodape - ESPACO_MOLDURA * 2;
}

export interface Layout {
  paisagem: boolean;
  /** pt do PDF por px do conteúdo */
  escala: number;
  fatias: [number, number][];
}

/**
 * Testa retrato e paisagem e fica com o que usa menos páginas; empate: o que deixa o conteúdo
 * maior; persistindo, a orientação preferida. Se passar só um pouco de uma página, reduz para
 * caber numa só (sem ficar abaixo de ESCALA_MIN_UMA_PAGINA).
 */
export function escolherLayout(
  largura: number,
  altura: number,
  folhas: [number, number][],
  preferePaisagem = false,
  grupos: [number, number][] = [],
  moldura?: Moldura,
  /** Orientações permitidas (padrão: as duas) */
  orientacoes: boolean[] = [false, true]
): Layout {
  const opcoes: Layout[] = [];
  const cortesFolhas = cortesValidos(folhas, altura);
  for (const paisagem of orientacoes) {
    const larguraUtil = (paisagem ? A4.longo : A4.curto) - MARGEM * 2;
    const alturaUtil = alturaParaConteudo(paisagem ? A4.curto : A4.longo, larguraUtil, moldura);
    const escala = Math.min(ESCALA_MAX, larguraUtil / largura);
    const alturaPagina = alturaUtil / escala;
    const gruposQueCabem = grupos.filter(([t, b]) => b - t <= alturaPagina);
    const cortesGrupos = gruposQueCabem.length ? cortesValidos([...folhas, ...gruposQueCabem], altura) : [];
    opcoes.push({ paisagem, escala, fatias: paginar(altura, alturaPagina, cortesFolhas, cortesGrupos) });
    const escalaUma = Math.min(escala, alturaUtil / altura);
    if (escalaUma >= ESCALA_MIN_UMA_PAGINA) opcoes.push({ paisagem, escala: escalaUma, fatias: [[0, altura]] });
  }
  opcoes.sort(
    (a, b) =>
      a.fatias.length - b.fatias.length ||
      b.escala - a.escala ||
      Number(b.paisagem === preferePaisagem) - Number(a.paisagem === preferePaisagem)
  );
  return opcoes[0];
}

// ------------------------------------------------------------------ preparação da página

/** Regras @media print do site, para aplicar durante a geração (sem duplicar o CSS) */
function regrasDeImpressao(): string {
  let css = "";
  for (const folha of Array.from(document.styleSheets)) {
    let regras: CSSRuleList;
    try {
      regras = folha.cssRules;
    } catch {
      continue; // folhas de outro domínio (Google Fonts) não podem ser lidas
    }
    for (const r of Array.from(regras)) {
      if (r instanceof CSSMediaRule && /\bprint\b/.test(r.media.mediaText)) {
        for (const dentro of Array.from(r.cssRules)) {
          if (!(dentro instanceof CSSPageRule)) css += dentro.cssText + "\n";
        }
      }
    }
  }
  return css;
}

/** Fotos com loading="lazy" fora da tela ainda não carregaram: força antes de fotografar */
async function carregarImagens(raiz: HTMLElement) {
  const imgs = Array.from(raiz.querySelectorAll("img"));
  await Promise.all(
    imgs.map(async (img) => {
      if (img.loading === "lazy") img.loading = "eager";
      if (img.complete && img.naturalWidth) return;
      await Promise.race([img.decode().catch(() => undefined), new Promise((ok) => setTimeout(ok, 4000))]);
    })
  );
}

/**
 * Caixas que rolam de lado na tela (tabelas largas, semana) são abertas e o conteúdo é alargado
 * para caber tudo: assim nada é cortado nas laterais. Devolve a função que desfaz.
 */
function abrirConteudoLargo(alvo: HTMLElement): () => void {
  const desfazer: (() => void)[] = [];
  const definir = (el: HTMLElement, prop: string, valor: string) => {
    const antes = el.style.getPropertyValue(prop);
    const prioridade = el.style.getPropertyPriority(prop);
    el.style.setProperty(prop, valor, "important");
    desfazer.push(() => el.style.setProperty(prop, antes, prioridade));
  };
  for (let volta = 0; volta < 3; volta++) {
    const caixa = alvo.getBoundingClientRect();
    let necessario = alvo.scrollWidth;
    for (const el of Array.from(alvo.querySelectorAll<HTMLElement>("*"))) {
      if (el.scrollWidth <= el.clientWidth + 1) continue;
      if (!/(auto|scroll|hidden|clip)/.test(getComputedStyle(el).overflowX)) continue;
      const r = el.getBoundingClientRect();
      necessario = Math.max(necessario, r.left - caixa.left + el.scrollWidth + (caixa.right - r.right));
      definir(el, "overflow", "visible");
    }
    if (necessario <= alvo.offsetWidth + 1) break;
    definir(alvo, "width", `${Math.ceil(necessario)}px`);
    definir(alvo, "max-width", "none");
  }
  return () => desfazer.reverse().forEach((f) => f());
}

/** Só os blocos mais internos: um "li" que contém uma sub-lista inteira não pode travar os cortes */
/** Posição (topo, base) dos grupos que devem ficar inteiros numa página */
function medirGrupos(alvo: HTMLElement): [number, number][] {
  const topo = alvo.getBoundingClientRect().top;
  return Array.from(alvo.querySelectorAll<HTMLElement>(GRUPOS_JUNTOS))
    .filter((el) => el.offsetParent !== null && el.getBoundingClientRect().height > 0)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return [r.top - topo, r.bottom - topo] as [number, number];
    });
}

function blocosFolha(alvo: HTMLElement): [number, number][] {
  const todos = Array.from(alvo.querySelectorAll<HTMLElement>(BLOCOS_INTEIROS)).filter(
    (el) => el.offsetParent !== null && el.getBoundingClientRect().height > 0
  );
  const conjunto = new Set(todos);
  const topo = alvo.getBoundingClientRect().top;
  return todos
    .filter((el) => !Array.from(el.querySelectorAll<HTMLElement>(BLOCOS_INTEIROS)).some((f) => conjunto.has(f)))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return [r.top - topo, r.bottom - topo] as [number, number];
    });
}

function blobParaDataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, erro) => {
    const fr = new FileReader();
    fr.onload = () => ok(fr.result as string);
    fr.onerror = () => erro(fr.error);
    fr.readAsDataURL(blob);
  });
}

let cacheFontes: Promise<string | null> | null = null;

/**
 * CSS das fontes da marca (Google Fonts) com os arquivos embutidos, só do subconjunto "latin"
 * (que já tem á, ç, ã...). Sem isso a biblioteca baixava todos os subconjuntos de todas as fontes
 * a cada PDF e levava ~25 s. Fica em cache para os próximos PDFs. Se falhar, o PDF sai com a
 * fonte padrão (texto continua certo).
 */
function cssDasFontes(): Promise<string | null> {
  if (!cacheFontes) {
    cacheFontes = (async () => {
      const link = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]');
      if (!link) return null;
      const css = await (await fetch(link.href)).text();
      const blocos = css.split(/(?=\/\*\s*[\w-]+\s*\*\/)/).filter((b) => /^\/\*\s*latin\s*\*\//.test(b));
      const urls = [...new Set(blocos.flatMap((b) => [...b.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1])))];
      const dados = new Map(
        await Promise.all(urls.map(async (u) => [u, await blobParaDataUrl(await (await fetch(u)).blob())] as const))
      );
      return blocos.map((b) => b.replace(/url\((https:[^)]+)\)/g, (_, u: string) => `url(${dados.get(u)})`)).join("\n");
    })().catch(() => {
      cacheFontes = null; // tenta de novo no próximo PDF
      return null;
    });
  }
  return cacheFontes;
}

type ToSvg = (typeof import("html-to-image"))["toSvg"];

/** Fotografa um elemento (SVG -> imagem -> canvas, sem depender de requestAnimationFrame) */
async function capturar(
  toSvg: ToSvg,
  el: HTMLElement,
  largura: number,
  altura: number,
  resolucao: number,
  fundo: string,
  fontes: string | null,
  estilo: Partial<CSSStyleDeclaration> = {}
): Promise<HTMLCanvasElement> {
  const svg = await toSvg(el, {
    width: largura,
    height: altura,
    backgroundColor: fundo,
    cacheBust: false,
    style: { margin: "0", ...estilo },
    ...(fontes ? { fontEmbedCSS: fontes } : { skipFonts: true }),
    filter: (no) => !(no instanceof HTMLElement && no.classList.contains("no-print")),
  });
  const imagem = new Image();
  await new Promise<void>((ok, erro) => {
    imagem.onload = () => ok();
    imagem.onerror = () => erro(new Error("Não foi possível montar a imagem do PDF"));
    imagem.src = svg;
  });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(largura * resolucao);
  canvas.height = Math.round(altura * resolucao);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = fundo;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(imagem, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Conteúdo diagramado na largura da folha (e não na da tela). Devolve a função que desfaz. */
function diagramarNaFolha(alvo: HTMLElement, largura: number): () => void {
  const antes = alvo.getAttribute("style");
  alvo.style.setProperty("width", `${largura}px`, "important");
  alvo.style.setProperty("max-width", "none", "important");
  alvo.style.setProperty("min-width", "0", "important");
  alvo.style.setProperty("box-sizing", "border-box", "important");
  return () => {
    if (antes === null) alvo.removeAttribute("style");
    else alvo.setAttribute("style", antes);
  };
}

/**
 * Cabeçalho e rodapé finos, desenhados no próprio PDF (texto nítido):
 * símbolo da Casa + "CASA DOS DISCÍPULOS" à esquerda, título e data à direita; rodapé com o site
 * e o número da página.
 */
async function desenharMoldura(
  pdf: import("jspdf").jsPDF,
  marca: boolean,
  titulo: string,
  pagina: number,
  total: number
) {
  const L = pdf.internal.pageSize.getWidth();
  const A = pdf.internal.pageSize.getHeight();
  const fonte = (estilo: "normal" | "bold" | "semi", tam: number) => {
    if (!marca) pdf.setFont("helvetica", estilo === "semi" ? "bold" : estilo);
    else if (estilo === "semi") pdf.setFont(FONTE.semi, "normal");
    else pdf.setFont(FONTE.texto, estilo);
    pdf.setFontSize(tam);
  };
  const topo = MARGEM;
  await desenharSimbolo(pdf, MARGEM, topo, 15, COR.marinho);
  fonte("semi", 6.5);
  pdf.setTextColor(...COR.azul);
  pdf.setCharSpace(1.2);
  pdf.text("CASA DOS DISCÍPULOS", MARGEM + 21, topo + 10);
  const larguraMarca = pdf.getTextWidth("CASA DOS DISCÍPULOS") + 19 * 1.2 + 21;
  pdf.setCharSpace(0);

  const data = dataDeHoje();
  fonte("normal", 7.5);
  pdf.setTextColor(200, 205, 205);
  const larguraData = pdf.getTextWidth(data);
  pdf.text(data, L - MARGEM, topo + 10, { align: "right" });
  fonte("bold", 9);
  pdf.setTextColor(...COR.creme);
  const espacoTitulo = L - MARGEM * 2 - larguraMarca - larguraData - 30;
  const t = pdf.splitTextToSize(titulo, Math.max(80, espacoTitulo))[0] as string;
  pdf.text(t, L - MARGEM - larguraData - 12, topo + 10, { align: "right" });
  pdf.setDrawColor(70, 84, 98);
  pdf.setLineWidth(0.5);
  pdf.line(MARGEM, topo + MOLDURA.cabecalho - 2, L - MARGEM, topo + MOLDURA.cabecalho - 2);

  fonte("normal", 6.5);
  pdf.setTextColor(170, 178, 178);
  pdf.text("casadosdiscipulos.com.br", MARGEM, A - MARGEM + 2);
  fonte("semi", 6.8);
  pdf.setTextColor(...COR.azul);
  pdf.text(`${pagina} / ${total}`, L - MARGEM, A - MARGEM + 2, { align: "right" });
}

/** Aviso por cima da tela enquanto o layout de PDF está aplicado */
function mostrarAviso(): () => void {
  const aviso = document.createElement("div");
  aviso.setAttribute("role", "status");
  aviso.textContent = "Gerando PDF…";
  aviso.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;" +
    "background:rgba(2,2,2,.92);color:#ebebeb;font:600 1.05rem Montserrat,system-ui,sans-serif";
  document.body.appendChild(aviso);
  return () => aviso.remove();
}

// ------------------------------------------------------------------ geração

export async function exportarPdf(nomeArquivo: string, opcoes: OpcoesPdf = {}): Promise<void> {
  const alvo = opcoes.alvo ?? document.getElementById("main-content") ?? document.body;
  const [{ toSvg }, { jsPDF }, fontes] = await Promise.all([
    import("html-to-image"),
    import("jspdf"),
    cssDasFontes(),
  ]);

  const fundo = getComputedStyle(document.body).backgroundColor || "rgb(42, 47, 47)";
  const tirarAviso = mostrarAviso();
  const estilo = document.createElement("style");
  // O painel de abertura da tela (título grande, abas) repete o que o cabeçalho do PDF já diz:
  // fica de fora, e o conteúdo aproveita a página
  estilo.textContent = `${regrasDeImpressao()}
    #main-content { padding-top: 12px !important; padding-bottom: 12px !important; }
    #main-content .sc-topo, #main-content .sc-abas, #main-content .pt-abertura { display: none !important; }
    /* Calendário: no papel vale a grade do mês; o painel do dia escolhido e a seleção ficam de fora */
    #main-content .cal { grid-template-columns: 1fr !important; }
    #main-content .cal-painel { display: none !important; }
    #main-content .cal-celula--selecionada { box-shadow: none !important; background: transparent !important; }`;
  const scrollAntes = window.scrollY;
  let desfazerLargura: () => void = () => {};

  try {
    const paisagem = !!opcoes.paisagem;
    const larguraUtilPt = (paisagem ? A4.longo : A4.curto) - MARGEM * 2;

    document.head.appendChild(estilo);
    document.body.classList.add("gerando-pdf");
    await carregarImagens(alvo);
    if (document.fonts?.ready) await document.fonts.ready;
    // setTimeout, não requestAnimationFrame: em aba em segundo plano o rAF não dispara
    await new Promise((ok) => setTimeout(ok, 60));
    // Diagrama na largura da folha; o que ainda for largo demais (tabela, semana) é aberto
    const desfazerFolha = diagramarNaFolha(alvo, Math.round(larguraUtilPt / ESCALA_ALVO));
    desfazerLargura = desfazerFolha;
    await new Promise((ok) => setTimeout(ok, 30));
    const desfazerAberto = abrirConteudoLargo(alvo);
    desfazerLargura = () => {
      desfazerAberto();
      desfazerFolha();
    };
    await new Promise((ok) => setTimeout(ok, 30));

    const largura = Math.max(alvo.scrollWidth, alvo.offsetWidth);
    const altura = alvo.scrollHeight;
    const layout = escolherLayout(largura, altura, blocosFolha(alvo), paisagem, medirGrupos(alvo), MOLDURA, [paisagem]);

    // Resolução: ~2,4 px de imagem por pt do PDF, dentro dos limites de canvas dos navegadores
    const resolucao = Math.max(
      1,
      Math.min(2.5, layout.escala * 2.4 * 1.34, 28000 / Math.max(1, altura), Math.sqrt(90_000_000 / Math.max(1, largura * altura)))
    );

    const canvas = await capturar(toSvg, alvo, largura, altura, resolucao, fundo, fontes);

    const pdf = new jsPDF({ orientation: layout.paisagem ? "landscape" : "portrait", unit: "pt", format: "a4", compress: true });
    const marca = await usarFontesDaMarca(pdf);
    const larguraPag = pdf.internal.pageSize.getWidth();
    const alturaPag = pdf.internal.pageSize.getHeight();
    const larguraConteudo = largura * layout.escala;
    const x = (larguraPag - larguraConteudo) / 2; // centralizado na página
    const [r, g, b] = (fundo.match(/\d+/g) || ["42", "47", "47"]).map(Number);
    const topoConteudo = MARGEM + MOLDURA.cabecalho + ESPACO_MOLDURA;
    const total = layout.fatias.length;

    for (const [n, [ini, fim]] of layout.fatias.entries()) {
      const fatia = document.createElement("canvas");
      fatia.width = canvas.width;
      fatia.height = Math.max(1, Math.round((fim - ini) * resolucao));
      fatia
        .getContext("2d")!
        .drawImage(canvas, 0, Math.round(ini * resolucao), canvas.width, fatia.height, 0, 0, canvas.width, fatia.height);
      if (n > 0) pdf.addPage();
      pdf.setFillColor(r, g, b);
      pdf.rect(0, 0, larguraPag, alturaPag, "F");
      pdf.addImage(fatia.toDataURL("image/jpeg", 0.9), "JPEG", x, topoConteudo, larguraConteudo, (fim - ini) * layout.escala);
      await desenharMoldura(pdf, marca, nomeArquivo, n + 1, total);
    }

    pdf.setProperties({ title: nomeArquivo, creator: "Casa dos Discípulos" });
    if (opcoes.aoGerar) opcoes.aoGerar(pdf.output("blob"));
    else pdf.save(nomeArquivoPdf(nomeArquivo));
  } finally {
    desfazerLargura();
    estilo.remove();
    document.body.classList.remove("gerando-pdf");
    window.scrollTo(0, scrollAntes);
    tirarAviso();
  }
}
