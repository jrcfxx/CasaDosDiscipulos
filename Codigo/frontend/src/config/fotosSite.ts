/**
 * Lugares do site com foto que a administração pode trocar (tela "Fotos do site").
 * Cada lugar tem a foto original do sistema, o enquadramento padrão e o texto que aparece
 * por cima dela (para a prévia ficar igual ao site). As chaves precisam existir também em
 * backend/src/config/fotosSite.js.
 */
import grupoCasa from "../assets/fotos/grupo-casa.jpg";
import celulaSofa from "../assets/fotos/celula-sofa.jpg";
import escolaBiblia from "../assets/fotos/escola-biblia.jpg";
import louvor from "../assets/fotos/louvor.jpg";
import portalMesa from "../assets/fotos/portal-mesa.jpg";
import celulaArLivre from "../assets/fotos/celula-ar-livre.jpg";
import celulaMesa from "../assets/fotos/celula-mesa.jpg";
import casalLeitura from "../assets/casal_leitura.jpeg";
import tresMulheres from "../assets/tres_mulheres.jpeg";
import programacao from "../assets/DSC00719.jpg";
import entrada from "../assets/IMG_6936.jpg";
import pastores from "../assets/fotos/pastores.jpg";

export type ChaveFoto =
  | "inicio-abertura"
  | "inicio-celulas"
  | "inicio-escola"
  | "inicio-casa"
  | "inicio-portal"
  | "casa-abertura"
  | "casa-missao"
  | "casa-visao"
  | "casa-programacao"
  | "casa-celulas"
  | "casa-pastores"
  | "celulas-abertura"
  | "escola-abertura"
  | "entrada";

/** abertura: painel grande do topo · cartao: painel menor · entrada: lateral da tela de login */
export type FormatoFoto = "abertura" | "cartao" | "entrada";

export interface LugarFoto {
  chave: ChaveFoto;
  pagina: string;
  /** Endereço da página onde a foto aparece */
  caminho: string;
  nome: string;
  /** Explica em linguagem simples onde a foto fica */
  onde: string;
  formato: FormatoFoto;
  padrao: string;
  focoPadrao: [number, number];
  previa: { cantos: [string, string]; titulo: string; destaque: string };
}

export const LUGARES_FOTO: LugarFoto[] = [
  {
    chave: "inicio-abertura", pagina: "Página inicial", caminho: "/", nome: "Abertura",
    onde: "A primeira coisa que as pessoas veem ao entrar no site, atrás de “Aqui é a nossa Casa”.",
    formato: "abertura", padrao: grupoCasa, focoPadrao: [50, 35],
    previa: { cantos: ["Comunidade Cristã", "Belo Horizonte"], titulo: "Aqui é a", destaque: "nossa Casa." },
  },
  {
    chave: "inicio-celulas", pagina: "Página inicial", caminho: "/", nome: "Cartão Células",
    onde: "Cartão “Comunhão perto de você”, que leva para a página das Células.",
    formato: "cartao", padrao: celulaSofa, focoPadrao: [30, 28],
    previa: { cantos: ["Células", "Terça · 20h"], titulo: "Comunhão", destaque: "perto de você" },
  },
  {
    chave: "inicio-escola", pagina: "Página inicial", caminho: "/", nome: "Cartão Escola de Discípulos",
    onde: "Cartão da Escola de Discípulos, ao lado do de Células.",
    formato: "cartao", padrao: escolaBiblia, focoPadrao: [50, 50],
    previa: { cantos: ["Aprendizado bíblico", "10 discipulados"], titulo: "Escola de", destaque: "Discípulos" },
  },
  {
    chave: "inicio-casa", pagina: "Página inicial", caminho: "/", nome: "Cartão Conheça a Casa",
    onde: "Cartão “Conheça a Casa”, que leva para a página A Casa.",
    formato: "cartao", padrao: louvor, focoPadrao: [50, 50],
    previa: { cantos: ["Missão e visão", "A Casa"], titulo: "Conheça a", destaque: "Casa" },
  },
  {
    chave: "inicio-portal", pagina: "Página inicial", caminho: "/", nome: "Cartão Portal do Discípulo",
    onde: "Cartão “Portal do Discípulo”, que leva para a entrada dos membros.",
    formato: "cartao", padrao: portalMesa, focoPadrao: [50, 55],
    previa: { cantos: ["Para membros", "Portal"], titulo: "Portal do", destaque: "Discípulo" },
  },
  {
    chave: "casa-abertura", pagina: "A Casa", caminho: "/sobre-nos", nome: "Abertura",
    onde: "Topo da página A Casa (missão e visão).",
    formato: "abertura", padrao: louvor, focoPadrao: [50, 40],
    previa: { cantos: ["Missão e visão", "Belo Horizonte"], titulo: "Conheça", destaque: "a Casa." },
  },
  {
    chave: "casa-missao", pagina: "A Casa", caminho: "/sobre-nos", nome: "Missão",
    onde: "Painel “Nossa missão” da página A Casa.",
    formato: "cartao", padrao: casalLeitura, focoPadrao: [50, 50],
    previa: { cantos: ["Por que existimos", "01"], titulo: "Nossa", destaque: "missão" },
  },
  {
    chave: "casa-visao", pagina: "A Casa", caminho: "/sobre-nos", nome: "Visão",
    onde: "Painel “Nossa visão” da página A Casa.",
    formato: "cartao", padrao: tresMulheres, focoPadrao: [50, 50],
    previa: { cantos: ["Quem queremos ser", "02"], titulo: "Nossa", destaque: "visão" },
  },
  {
    chave: "casa-pastores", pagina: "A Casa", caminho: "/sobre-nos", nome: "Pastores",
    onde: "Foto dos pastores, no painel “Nossos pastores” da página A Casa.",
    formato: "cartao", padrao: pastores, focoPadrao: [50, 30],
    previa: { cantos: ["Liderança", "Pastores"], titulo: "Nossos", destaque: "pastores" },
  },
  {
    chave: "casa-programacao", pagina: "A Casa", caminho: "/sobre-nos", nome: "Programação",
    onde: "Painel “Acompanhe nossa programação”, no fim da página A Casa.",
    formato: "cartao", padrao: programacao, focoPadrao: [50, 50],
    previa: { cantos: ["Venha nos visitar", "Domingo · 18h30"], titulo: "Acompanhe nossa", destaque: "programação" },
  },
  {
    chave: "casa-celulas", pagina: "A Casa", caminho: "/sobre-nos", nome: "Cartão Células",
    onde: "Cartão “Comunhão perto de você”, no fim da página A Casa.",
    formato: "cartao", padrao: celulaArLivre, focoPadrao: [50, 25],
    previa: { cantos: ["Células", "Terça · 20h"], titulo: "Comunhão", destaque: "perto de você" },
  },
  {
    chave: "celulas-abertura", pagina: "Células", caminho: "/celulas", nome: "Abertura",
    onde: "Topo da página Células.",
    formato: "abertura", padrao: celulaMesa, focoPadrao: [50, 50],
    previa: { cantos: ["Comunhão nas casas", "Belo Horizonte"], titulo: "Células", destaque: "da Casa" },
  },
  {
    chave: "escola-abertura", pagina: "Escola de Discípulos", caminho: "/escola-de-discipulos", nome: "Abertura",
    onde: "Topo da página Escola de Discípulos.",
    formato: "abertura", padrao: escolaBiblia, focoPadrao: [50, 50],
    previa: { cantos: ["Escola de Discípulos", "Trilha de crescimento"], titulo: "Trilha de", destaque: "crescimento" },
  },
  {
    chave: "entrada", pagina: "Entrada dos membros", caminho: "/login", nome: "Tela de entrada",
    onde: "Ao lado do formulário de login e da criação de senha.",
    formato: "entrada", padrao: entrada, focoPadrao: [50, 50],
    previa: { cantos: ["Portal do Discípulo", "Casa dos Discípulos"], titulo: "Aqui é a", destaque: "nossa Casa." },
  },
];

export const LUGAR_POR_CHAVE = Object.fromEntries(LUGARES_FOTO.map((l) => [l.chave, l])) as Record<ChaveFoto, LugarFoto>;
