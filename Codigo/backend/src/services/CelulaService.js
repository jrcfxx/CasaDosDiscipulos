import CelulaModel from "../models/CelulaModel.js";
import CelulaFotoService from "./CelulaFotoService.js";
import { NotFoundError, ValidationError } from "../utils/AppError.js";

/**
 * Service para operações relacionadas a células
 * Contém lógica de negócio para gerenciamento de células
 */
/**
 * Tira rua e número do endereço: "Rua X, 123 - Bairro" → "Bairro".
 * Endereço sem número (ex.: "Contagem/MG") já é só a região e fica como está.
 */
export function enderecoPublico(endereco) {
  const e = String(endereco || "").trim();
  if (!e) return null;
  if (!/\d/.test(e)) return e;
  const partes = e.split(/\s+[-–]\s+/);
  const regiao = partes.length > 1 ? partes[partes.length - 1].trim() : "";
  return regiao && !/\d/.test(regiao) ? regiao : null;
}

const CelulaService = {
  /**
   * Busca todas as células
   * @returns {Promise<Array>} Lista de células
   */
  async getAll() {
    return CelulaModel.getAll();
  },

  /**
   * Busca células ativas
   * @returns {Promise<Array>} Lista de células ativas
   */
  async getActive() {
    return CelulaModel.getActive();
  },

  /**
   * Lista para a página pública "Células" (sem login): só o que um visitante precisa para escolher.
   * O endereço vira só o bairro/cidade — rua e número são a casa de alguém e só saem para quem está
   * logado — e os ids internos dos líderes não saem.
   */
  async getPublicas() {
    const celulas = await CelulaModel.getActive();
    return celulas.map((c) => ({
      id_celula: c.id_celula,
      nome: c.nome,
      categoria: c.categoria,
      endereco: enderecoPublico(c.endereco),
      dia_reuniao: c.dia_reuniao,
      horario_reuniao: c.horario_reuniao,
      modalidade: c.modalidade,
      imagem_url: c.imagem_url,
      ativa: c.ativa,
      nome_lider: c.nome_lider ?? null,
      lideres: (c.lideres || []).map((l) => ({ nome: l.nome })),
    }));
  },

  /**
   * Busca célula por ID
   * @param {number} id - ID da célula
   * @returns {Promise<Object>} Dados da célula
   * @throws {ValidationError} Se ID for inválido
   * @throws {NotFoundError} Se célula não for encontrada
   */
  async getById(id) {
    const numericId = Number(id);

    if (isNaN(numericId) || numericId <= 0) {
      throw new ValidationError("ID inválido");
    }

    const celula = await CelulaModel.getById(numericId);
    if (!celula) {
      throw new NotFoundError("Célula não encontrada");
    }

    return celula;
  },

  /**
   * Busca células de um líder
   * @param {number} idLider - ID do líder
   * @returns {Promise<Array>} Lista de células do líder
   */
  async getByLider(idLider) {
    return CelulaModel.getByLider(idLider);
  },

  /**
   * Cria nova célula
   * @param {Object} data - Dados da célula
   * @returns {Promise<Object>} Célula criada
   * @throws {ValidationError} Se dados forem inválidos
   */
  async create(data) {
    // Validações
    if (!data.nome || data.nome.trim().length < 3) {
      throw new ValidationError(
        "Nome da célula deve ter no mínimo 3 caracteres"
      );
    }

    const idLideres = data.id_lideres ?? (data.id_lider ? [data.id_lider] : []);
    if (!Array.isArray(idLideres) || idLideres.length === 0) {
      throw new ValidationError("Célula deve ter pelo menos um líder");
    }

    // Cria célula (tabela usa endereco)
    const novaCelula = await CelulaModel.create({
      nome: data.nome.trim(),
      endereco: (data.endereco || data.local_reuniao || "").toString().trim() || null,
      id_lideres: idLideres,
      dia_reuniao: data.dia_reuniao || null,
      horario_reuniao: data.horario_reuniao || null,
      categoria: data.categoria?.trim() || null,
      modalidade: data.modalidade || "presencial",
      imagem_url: data.imagem_url || null,
      gd_mae: data.gd_mae?.trim() || null,
      ativa: data.ativa ?? true,
    });

    return novaCelula;
  },

  /**
   * Atualiza dados da célula
   * @param {number} id - ID da célula
   * @param {Object} data - Dados para atualizar
   * @returns {Promise<Object>} Célula atualizada
   * @throws {ValidationError} Se dados forem inválidos
   */
  async update(id, data) {
    // Verifica se célula existe
    await this.getById(id);

    const dadosAtualizacao = {};

    if (data.nome !== undefined) {
      if (data.nome.trim().length < 3) {
        throw new ValidationError(
          "Nome da célula deve ter no mínimo 3 caracteres"
        );
      }
      dadosAtualizacao.nome = data.nome.trim();
    }

    if (data.endereco !== undefined)
      dadosAtualizacao.endereco = data.endereco?.trim() || null;
    if (data.local_reuniao !== undefined)
      dadosAtualizacao.endereco = data.local_reuniao?.trim() || null;

    if (data.id_lideres !== undefined) dadosAtualizacao.id_lideres = data.id_lideres;
    if (data.id_lider !== undefined) dadosAtualizacao.id_lideres = [data.id_lider];
    if (data.dia_reuniao !== undefined)
      dadosAtualizacao.dia_reuniao = data.dia_reuniao;
    if (data.horario_reuniao !== undefined)
      dadosAtualizacao.horario_reuniao = data.horario_reuniao;
    if (data.categoria !== undefined)
      dadosAtualizacao.categoria = data.categoria?.trim() || null;
    if (data.modalidade !== undefined)
      dadosAtualizacao.modalidade = data.modalidade || null;
    if (data.imagem_url !== undefined)
      dadosAtualizacao.imagem_url = data.imagem_url || null;
    if (data.gd_mae !== undefined)
      dadosAtualizacao.gd_mae = data.gd_mae?.trim() || null;
    if (data.ativa !== undefined) dadosAtualizacao.ativa = data.ativa;

    // Atualiza célula
    await CelulaModel.update(id, dadosAtualizacao);

    return this.getById(id);
  },

  /**
   * Remove célula
   * @param {number} id - ID da célula
   * @returns {Promise<void>}
   */
  async delete(id) {
    const celula = await this.getById(id);
    await CelulaModel.delete(id);
    // A foto enviada para esta célula não é usada por mais ninguém
    await CelulaFotoService.apagarArquivoDa(celula?.imagem_url);
  },
};

export default CelulaService;
