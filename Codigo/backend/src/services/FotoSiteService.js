/**
 * Fotos do site trocadas pela administração.
 *
 * Segurança do envio:
 *  - só lugares conhecidos (config/fotosSite.js);
 *  - a imagem é DECODIFICADA e REGRAVADA como JPEG pelo servidor (sharp): o arquivo enviado nunca
 *    é salvo como veio — um arquivo disfarçado de imagem não passa, e os metadados (GPS, câmera)
 *    somem;
 *  - limite de 50 megapixels na decodificação (evita "bombas" de imagem) e tamanho mínimo;
 *  - nome de arquivo aleatório, numa pasta só para isso (servida com os cabeçalhos de /uploads).
 * Histórico: guarda as fotos anteriores de cada lugar para voltar atrás; as mais antigas saem.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import knex from "../database/index.js";
import { LUGARES_FOTO, lugarExiste } from "../config/fotosSite.js";
import { NotFoundError, ValidationError } from "../utils/AppError.js";
import RegistroSegurancaService, { EVENTOS } from "./RegistroSegurancaService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PASTA_FOTOS = path.join(__dirname, "..", "..", "uploads", "site");
const URL_FOTOS = "/uploads/site";

const LADO_MAXIMO = 2400;
const LADO_MINIMO = 800;
const MAX_PIXELS = 50_000_000;
const HISTORICO_POR_LUGAR = 6;

let sharpPromise = null;
const carregarSharp = () => {
  sharpPromise ??= import("sharp").then((m) => m.default);
  return sharpPromise;
};

const urlDe = (arquivo) => `${URL_FOTOS}/${arquivo}`;
const foco = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 50;
};
/** Texto simples, uma linha, sem caracteres de controle */
const textoSimples = (t) =>
  String(t ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200) || null;

function exigirLugar(chave) {
  if (!lugarExiste(chave)) throw new NotFoundError("Esse lugar do site não existe.");
}

/** Decodifica, corrige a orientação, reduz e regrava como JPEG (sem metadados) */
export async function processarImagem(buffer) {
  const sharp = await carregarSharp();
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: "error" }).metadata();
  } catch {
    throw new ValidationError("Esse arquivo não é uma foto que o sistema consiga abrir. Envie JPG, PNG ou WebP.");
  }
  if (!["jpeg", "png", "webp"].includes(meta.format)) {
    throw new ValidationError("Envie uma foto em JPG, PNG ou WebP.");
  }
  const giro = meta.orientation && meta.orientation >= 5; // EXIF que troca largura e altura
  const largura = giro ? meta.height : meta.width;
  const altura = giro ? meta.width : meta.height;
  if (Math.max(largura, altura) < LADO_MINIMO) {
    throw new ValidationError(`Essa foto é pequena demais (${largura}×${altura}). Use uma com pelo menos ${LADO_MINIMO} pixels no lado maior.`);
  }
  try {
    const saida = await sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: "error" })
      .rotate()
      .resize({ width: LADO_MAXIMO, height: LADO_MAXIMO, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#2a2f2f" }) // PNG com transparência: fundo grafite da Casa
      .jpeg({ quality: 82, mozjpeg: true, progressive: true })
      .toBuffer({ resolveWithObject: true });
    return { buffer: saida.data, largura: saida.info.width, altura: saida.info.height };
  } catch {
    throw new ValidationError("Não foi possível preparar essa foto. Tente outra ou salve-a de novo em JPG.");
  }
}

async function gravar(chave, buffer) {
  await fs.mkdir(PASTA_FOTOS, { recursive: true });
  const arquivo = `${chave}-${crypto.randomBytes(12).toString("hex")}.jpg`;
  await fs.writeFile(path.join(PASTA_FOTOS, arquivo), buffer, { flag: "wx" });
  return arquivo;
}

async function apagarArquivo(arquivo) {
  if (!arquivo || arquivo.includes("/") || arquivo.includes("\\")) return;
  await fs.unlink(path.join(PASTA_FOTOS, arquivo)).catch(() => {});
}

/** Mantém só as fotos anteriores mais recentes de cada lugar (e apaga os arquivos que saíram) */
async function podarHistorico(trx, chave) {
  const sobras = await trx("site_foto_historico")
    .where({ chave })
    .orderBy("usada_ate", "desc")
    .orderBy("id", "desc")
    .offset(HISTORICO_POR_LUGAR)
    .limit(1000)
    .select("id", "arquivo");
  if (!sobras.length) return [];
  await trx("site_foto_historico").whereIn("id", sobras.map((s) => s.id)).del();
  return sobras.map((s) => s.arquivo);
}

const registrar = (req, evento, chave, extra = {}) =>
  RegistroSegurancaService.registrar(req, {
    evento,
    id_ator: req?.usuario?.id_usuario,
    detalhes: { lugar: LUGARES_FOTO[chave] || chave, ...extra },
  });

const FotoSiteService = {
  /** Público: { chave: { url, foco_x, foco_y, descricao } } das fotos trocadas */
  async emUso() {
    const linhas = await knex("site_foto").select("chave", "arquivo", "foco_x", "foco_y", "descricao", "atualizado_em");
    const mapa = {};
    for (const l of linhas) {
      if (!lugarExiste(l.chave)) continue;
      mapa[l.chave] = {
        url: urlDe(l.arquivo),
        foco_x: l.foco_x,
        foco_y: l.foco_y,
        descricao: l.descricao,
        versao: new Date(l.atualizado_em).getTime(),
      };
    }
    return mapa;
  },

  /** Admin: cada lugar com a foto em uso (ou original), quem trocou e as fotos anteriores */
  async paraAdmin() {
    const [atuais, historico] = await Promise.all([
      knex("site_foto as f").leftJoin("usuario as u", "u.id_usuario", "f.atualizado_por").select("f.*", "u.nome as atualizado_por_nome"),
      knex("site_foto_historico").orderBy("usada_ate", "desc").orderBy("id", "desc").select("id", "chave", "arquivo", "foco_x", "foco_y", "descricao", "usada_ate"),
    ]);
    const porChave = new Map(atuais.map((a) => [a.chave, a]));
    return Object.keys(LUGARES_FOTO).map((chave) => {
      const a = porChave.get(chave);
      return {
        chave,
        nome: LUGARES_FOTO[chave],
        personalizada: Boolean(a),
        url: a ? urlDe(a.arquivo) : null,
        foco_x: a?.foco_x ?? null,
        foco_y: a?.foco_y ?? null,
        descricao: a?.descricao ?? null,
        atualizado_em: a?.atualizado_em ?? null,
        atualizado_por: a?.atualizado_por_nome ?? null,
        anteriores: historico
          .filter((h) => h.chave === chave)
          .map((h) => ({ id: h.id, url: urlDe(h.arquivo), foco_x: h.foco_x, foco_y: h.foco_y, descricao: h.descricao, usada_ate: h.usada_ate })),
      };
    });
  },

  /** Nova foto para o lugar (a anterior vai para o histórico) */
  async trocar(chave, arquivoEnviado, { foco_x, foco_y, descricao }, req) {
    exigirLugar(chave);
    if (!arquivoEnviado?.buffer?.length) throw new ValidationError("Escolha uma foto para enviar.");
    const imagem = await processarImagem(arquivoEnviado.buffer);
    const arquivo = await gravar(chave, imagem.buffer);
    let removidos = [];
    try {
      await knex.transaction(async (trx) => {
        const atual = await trx("site_foto").where({ chave }).forUpdate().first();
        if (atual) {
          await trx("site_foto_historico").insert({
            chave, arquivo: atual.arquivo, foco_x: atual.foco_x, foco_y: atual.foco_y,
            descricao: atual.descricao, criado_por: atual.atualizado_por,
          });
          await trx("site_foto").where({ chave }).del();
        }
        await trx("site_foto").insert({
          chave, arquivo, foco_x: foco(foco_x), foco_y: foco(foco_y), descricao: textoSimples(descricao),
          atualizado_por: req?.usuario?.id_usuario ?? null,
        });
        removidos = await podarHistorico(trx, chave);
      });
    } catch (e) {
      await apagarArquivo(arquivo);
      throw e;
    }
    await Promise.all(removidos.map(apagarArquivo));
    await registrar(req, EVENTOS.FOTO_SITE_ALTERADA, chave, { largura: imagem.largura, altura: imagem.altura });
    return this.paraAdmin();
  },

  /** Só o enquadramento e/ou a descrição da foto em uso */
  async ajustar(chave, { foco_x, foco_y, descricao }, req) {
    exigirLugar(chave);
    const atual = await knex("site_foto").where({ chave }).first();
    if (!atual) throw new ValidationError("Esse lugar usa a foto original. Envie uma foto nova para poder ajustar.");
    await knex("site_foto").where({ chave }).update({
      foco_x: foco_x === undefined ? atual.foco_x : foco(foco_x),
      foco_y: foco_y === undefined ? atual.foco_y : foco(foco_y),
      descricao: descricao === undefined ? atual.descricao : textoSimples(descricao),
      atualizado_por: req?.usuario?.id_usuario ?? null,
      atualizado_em: knex.fn.now(),
    });
    await registrar(req, EVENTOS.FOTO_SITE_ALTERADA, chave, { so_ajuste: true });
    return this.paraAdmin();
  },

  /** Volta a usar uma foto anterior do mesmo lugar (a atual vai para o histórico) */
  async usarAnterior(chave, idHistorico, req) {
    exigirLugar(chave);
    let removidos = [];
    await knex.transaction(async (trx) => {
      const escolhida = await trx("site_foto_historico").where({ id: Number(idHistorico), chave }).forUpdate().first();
      if (!escolhida) throw new NotFoundError("Essa foto anterior não está mais disponível.");
      const atual = await trx("site_foto").where({ chave }).forUpdate().first();
      if (atual) {
        await trx("site_foto_historico").insert({
          chave, arquivo: atual.arquivo, foco_x: atual.foco_x, foco_y: atual.foco_y,
          descricao: atual.descricao, criado_por: atual.atualizado_por,
        });
        await trx("site_foto").where({ chave }).del();
      }
      await trx("site_foto_historico").where({ id: escolhida.id }).del();
      await trx("site_foto").insert({
        chave, arquivo: escolhida.arquivo, foco_x: escolhida.foco_x, foco_y: escolhida.foco_y,
        descricao: escolhida.descricao, atualizado_por: req?.usuario?.id_usuario ?? null,
      });
      removidos = await podarHistorico(trx, chave);
    });
    await Promise.all(removidos.map(apagarArquivo));
    await registrar(req, EVENTOS.FOTO_SITE_RESTAURADA, chave, { foto: "anterior" });
    return this.paraAdmin();
  },

  /** Volta à foto original do sistema (a atual fica no histórico) */
  async voltarOriginal(chave, req) {
    exigirLugar(chave);
    let removidos = [];
    await knex.transaction(async (trx) => {
      const atual = await trx("site_foto").where({ chave }).forUpdate().first();
      if (!atual) return;
      await trx("site_foto_historico").insert({
        chave, arquivo: atual.arquivo, foco_x: atual.foco_x, foco_y: atual.foco_y,
        descricao: atual.descricao, criado_por: atual.atualizado_por,
      });
      await trx("site_foto").where({ chave }).del();
      removidos = await podarHistorico(trx, chave);
    });
    await Promise.all(removidos.map(apagarArquivo));
    await registrar(req, EVENTOS.FOTO_SITE_RESTAURADA, chave, { foto: "original" });
    return this.paraAdmin();
  },
};

export default FotoSiteService;
