/**
 * Foto de cada célula (aparece no cartão da célula na página pública "Células").
 *
 * Segurança: a foto chega pela memória (middleware receberFoto), é aberta e regravada
 * por processarImagem (confere se é mesmo uma imagem, tira GPS/metadados, reduz) e
 * ganha um nome aleatório. Só apagamos arquivos que este serviço criou: as fotos
 * iniciais (seed) podem ser usadas por mais de uma célula.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import knex from "../database/index.js";
import { processarImagem } from "./FotoSiteService.js";
import { NotFoundError, ValidationError } from "../utils/AppError.js";
import RegistroSegurancaService, { EVENTOS } from "./RegistroSegurancaService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PASTA_CELULAS = path.join(__dirname, "..", "..", "uploads", "celulas");
const URL_CELULAS = "/uploads/celulas";
const NOSSO_ARQUIVO = /^\/uploads\/celulas\/(celula-\d+-[a-f0-9]{24}\.jpg)$/;

async function buscarCelula(id) {
  const idNum = Number(id);
  if (!Number.isInteger(idNum) || idNum <= 0) throw new NotFoundError("Célula não encontrada.");
  const celula = await knex("celula").where({ id_celula: idNum }).first("id_celula", "nome", "imagem_url");
  if (!celula) throw new NotFoundError("Célula não encontrada.");
  return celula;
}

async function apagarSeFoiNosso(url) {
  const m = NOSSO_ARQUIVO.exec(url || "");
  if (m) await fs.unlink(path.join(PASTA_CELULAS, m[1])).catch(() => {});
}

const registrar = (req, celula, extra = {}) =>
  RegistroSegurancaService.registrar(req, {
    evento: extra.foto === "original" ? EVENTOS.FOTO_SITE_RESTAURADA : EVENTOS.FOTO_SITE_ALTERADA,
    id_ator: req?.usuario?.id_usuario,
    detalhes: { lugar: `Célula ${celula.nome}`, ...extra },
  });

const CelulaFotoService = {
  /** Troca a foto da célula. Devolve { imagem_url } */
  async trocar(id, arquivo, req) {
    const celula = await buscarCelula(id);
    if (!arquivo?.buffer?.length) throw new ValidationError("Escolha uma foto para enviar.");
    const { buffer } = await processarImagem(arquivo.buffer);

    await fs.mkdir(PASTA_CELULAS, { recursive: true });
    const nome = `celula-${celula.id_celula}-${crypto.randomBytes(12).toString("hex")}.jpg`;
    await fs.writeFile(path.join(PASTA_CELULAS, nome), buffer, { flag: "wx" });
    const url = `${URL_CELULAS}/${nome}`;

    try {
      await knex("celula").where({ id_celula: celula.id_celula }).update({ imagem_url: url });
    } catch (e) {
      await fs.unlink(path.join(PASTA_CELULAS, nome)).catch(() => {});
      throw e;
    }
    await apagarSeFoiNosso(celula.imagem_url);
    await registrar(req, celula);
    return { imagem_url: url };
  },

  /** Tira a foto: a página volta a mostrar a foto padrão das células */
  async remover(id, req) {
    const celula = await buscarCelula(id);
    await knex("celula").where({ id_celula: celula.id_celula }).update({ imagem_url: null });
    await apagarSeFoiNosso(celula.imagem_url);
    await registrar(req, celula, { foto: "original" });
    return { imagem_url: null };
  },

  /** Ao excluir a célula, apaga a foto enviada para ela */
  apagarArquivoDa: apagarSeFoiNosso,
};

export default CelulaFotoService;
