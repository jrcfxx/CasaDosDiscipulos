/**
 * Identidade da Casa nos PDFs (jsPDF): paleta, fontes da marca e o símbolo no círculo.
 * As fontes (Montserrat e Anton, licença OFL) ficam em assets/fontes, reduzidas aos caracteres do
 * português (~30 KB cada), e só são baixadas quando alguém gera um PDF.
 */
import type { jsPDF } from "jspdf";
import urlRegular from "../assets/fontes/Montserrat-Regular.ttf?url";
import urlItalico from "../assets/fontes/Montserrat-Italic.ttf?url";
import urlSemi from "../assets/fontes/Montserrat-SemiBold.ttf?url";
import urlNegrito from "../assets/fontes/Montserrat-Bold.ttf?url";
import urlAnton from "../assets/fontes/Anton-Regular.ttf?url";
import simbolo from "../assets/logo_mark.png";

export type Rgb = readonly [number, number, number];

/** Paleta atualizada da Casa, em RGB */
export const COR: Record<"azul" | "marinho" | "laranja" | "laranjaEscuro" | "creme" | "grafite" | "grafiteSuave", Rgb> = {
  azul: [193, 211, 227],
  marinho: [0, 50, 108],
  laranja: [239, 153, 25],
  /** laranja escurecido para texto pequeno sobre o creme (contraste AA) */
  laranjaEscuro: [168, 101, 10],
  creme: [255, 250, 240],
  grafite: [42, 47, 47],
  grafiteSuave: [92, 99, 99],
};

/** Famílias registradas no jsPDF */
export const FONTE = { texto: "Montserrat", semi: "MontserratSemi", titulo: "Anton" } as const;

function base64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

let cache: Promise<Record<string, string>> | null = null;

/** Baixa as fontes uma vez (fica em memória para os próximos PDFs) */
function arquivosDasFontes(): Promise<Record<string, string>> {
  if (!cache) {
    const lista: [string, string][] = [
      ["Montserrat-Regular.ttf", urlRegular],
      ["Montserrat-Italic.ttf", urlItalico],
      ["Montserrat-SemiBold.ttf", urlSemi],
      ["Montserrat-Bold.ttf", urlNegrito],
      ["Anton-Regular.ttf", urlAnton],
    ];
    cache = Promise.all(lista.map(async ([nome, url]) => [nome, base64(await (await fetch(url)).arrayBuffer())] as const))
      .then((pares) => Object.fromEntries(pares))
      .catch((e) => {
        cache = null;
        throw e;
      });
  }
  return cache;
}

/** Registra as fontes da marca no documento. Se não carregarem, o PDF sai em Helvetica. */
export async function usarFontesDaMarca(pdf: jsPDF): Promise<boolean> {
  try {
    const f = await arquivosDasFontes();
    const registrar = (arquivo: string, familia: string, estilo: string) => {
      pdf.addFileToVFS(arquivo, f[arquivo]);
      pdf.addFont(arquivo, familia, estilo);
    };
    registrar("Montserrat-Regular.ttf", FONTE.texto, "normal");
    registrar("Montserrat-Italic.ttf", FONTE.texto, "italic");
    registrar("Montserrat-Bold.ttf", FONTE.texto, "bold");
    // Não há negrito-itálico: usa o negrito
    pdf.addFont("Montserrat-Bold.ttf", FONTE.texto, "bolditalic");
    registrar("Montserrat-SemiBold.ttf", FONTE.semi, "normal");
    registrar("Anton-Regular.ttf", FONTE.titulo, "normal");
    return true;
  } catch {
    return false;
  }
}

let cacheSimbolo: Promise<HTMLImageElement> | null = null;

function imagemDoSimbolo(): Promise<HTMLImageElement> {
  if (!cacheSimbolo) {
    cacheSimbolo = new Promise((ok, erro) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => {
        cacheSimbolo = null;
        erro(new Error("símbolo"));
      };
      img.src = simbolo;
    });
  }
  return cacheSimbolo;
}

/** Símbolo da Casa (branco) dentro de um círculo da cor dada — a "assinatura" reduzida da marca */
export async function desenharSimbolo(pdf: jsPDF, x: number, y: number, diametro: number, fundo: Rgb = COR.marinho) {
  pdf.setFillColor(...fundo);
  pdf.circle(x + diametro / 2, y + diametro / 2, diametro / 2, "F");
  try {
    const img = await imagemDoSimbolo();
    const lado = diametro * 0.56;
    pdf.addImage(img, "PNG", x + (diametro - lado) / 2, y + (diametro - lado) / 2, lado, lado, "simbolo-casa");
  } catch {
    /* sem o desenho, fica só o círculo */
  }
}

/** Só o desenho do símbolo, grande e quase transparente (marca d'água sobre fundo escuro) */
export async function marcaDagua(pdf: jsPDF, x: number, y: number, lado: number, opacidade = 0.08) {
  try {
    const img = await imagemDoSimbolo();
    const GS = (pdf as unknown as { GState: new (o: { opacity: number }) => unknown }).GState;
    pdf.saveGraphicsState();
    pdf.setGState(new GS({ opacity: opacidade }) as never);
    pdf.addImage(img, "PNG", x, y, lado, lado, "simbolo-casa");
    pdf.restoreGraphicsState();
  } catch {
    /* sem imagem ou sem transparência: sem marca d'água */
  }
}

export function dataDeHoje(): string {
  return new Date().toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
}

/** Nome de arquivo seguro para o PDF */
export function nomeArquivoPdf(nome: string): string {
  const limpo = nome.replace(/[<>:"/\\|?*]+/g, " ").replace(/\s+/g, " ").trim() || "documento";
  return `${limpo}.pdf`;
}
