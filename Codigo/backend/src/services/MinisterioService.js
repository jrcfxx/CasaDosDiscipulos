import knex from "../database/index.js";
import MinisterioModel from "../models/MinisterioModel.js";
import { NotFoundError, ValidationError } from "../utils/AppError.js";
import { USER_TYPES } from "../utils/constants.js";
import EstruturaMinisterioService from "./EstruturaMinisterioService.js";

const MinisterioService = {
  async getAll(incluirInativos = false) {
    const ministerios = await MinisterioModel.getAll(incluirInativos);
    const mapa = await MinisterioModel.listarMapaParalelismos();
    return await Promise.all(
      ministerios.map(async (m) => {
        const lideres = await MinisterioModel.getLideresByMinisterio(m.id_ministerio);
        return {
          ...m,
          lideres,
          id_paralelismos: mapa[m.id_ministerio] || [],
        };
      })
    );
  },

  async getById(id, incluirLideres = true) {
    const parsed = this._parseId(id);
    const m = await MinisterioModel.getById(parsed);
    if (!m) throw new NotFoundError("Ministério não encontrado");
    if (incluirLideres) {
      m.lideres = await MinisterioModel.getLideresByMinisterio(parsed);
    }
    m.id_paralelismos = await MinisterioModel.getParalelismos(parsed);
    return m;
  },

  async create(data) {
    if (!data.nome || !data.nome.trim()) {
      throw new ValidationError("Nome do ministério é obrigatório");
    }
    const ministerio = await MinisterioModel.create({
      nome: data.nome.trim(),
      descricao: data.descricao?.trim() || null,
      ativo: data.ativo !== undefined ? data.ativo : true,
      ordem: data.ordem ?? 0,
    });
    if (data.id_lideres?.length) {
      await MinisterioModel.setLideres(ministerio.id_ministerio, data.id_lideres);
      ministerio.lideres = await MinisterioModel.getLideresByMinisterio(ministerio.id_ministerio);
    }
    if (data.id_paralelismos !== undefined) {
      await MinisterioModel.setParalelismos(ministerio.id_ministerio, data.id_paralelismos);
    }
    ministerio.id_paralelismos = await MinisterioModel.getParalelismos(ministerio.id_ministerio);
    return ministerio;
  },

  async update(id, data) {
    const parsed = this._parseId(id);
    const atual = await MinisterioModel.getById(parsed);
    if (!atual) throw new NotFoundError("Ministério não encontrado");

    const update = {};
    if (data.nome !== undefined) update.nome = data.nome.trim();
    if (data.descricao !== undefined) update.descricao = data.descricao?.trim() || null;
    if (data.ativo !== undefined) update.ativo = data.ativo;
    if (data.ordem !== undefined) update.ordem = data.ordem;
    if (Object.keys(update).length) await MinisterioModel.update(parsed, update);
    if (data.id_lideres !== undefined) {
      await MinisterioModel.setLideres(parsed, data.id_lideres || []);
    }
    if (data.id_paralelismos !== undefined) {
      await MinisterioModel.setParalelismos(parsed, data.id_paralelismos || []);
    }

    // Sincroniza escala_area: quando o nome do ministério muda, atualiza as áreas da escala que usam o nome antigo
    if (update.nome && atual.nome !== update.nome) {
      await knex("escala_area").where("nome", atual.nome).update({ nome: update.nome });
    }

    if (update.ativo === false || update.ativo === 0) await this._removerAreasFuturasVazias(parsed);

    return await this.getById(parsed);
  },

  async delete(id) {
    const parsed = this._parseId(id);
    await this.getById(parsed, false);
    // Antes de excluir: a FK vira NULL e a área ficaria órfã na escala
    await this._removerAreasFuturasVazias(parsed);
    await MinisterioModel.delete(parsed);
  },

  /** Tira o ministério dos eventos que ainda vão acontecer, quando ninguém está escalado nele */
  async _removerAreasFuturasVazias(idMinisterio) {
    const vazias = await knex("escala_area as a")
      .join("escala_evento as e", "e.id_escala_evento", "a.id_escala_evento")
      .leftJoin("escala_atribuicao as t", "t.id_escala_area", "a.id_escala_area")
      .where("a.id_ministerio", idMinisterio)
      .where("e.data_hora", ">=", knex.fn.now())
      .whereNull("t.id_escala_atribuicao")
      .pluck("a.id_escala_area");
    if (vazias.length) await knex("escala_area").whereIn("id_escala_area", vazias).del();
  },

  async getParticipantes(id) {
    const parsed = this._parseId(id);
    await this.getById(parsed, false);
    return await MinisterioModel.getParticipantesByMinisterio(parsed);
  },

  async setParticipantes(id, idUsuarios) {
    const parsed = this._parseId(id);
    await this.getById(parsed, false);
    await MinisterioModel.setParticipantes(parsed, idUsuarios || []);
  },

  /**
   * Tela "Ministérios": admin recebe todos (inclusive inativos); líder, só os que lidera.
   * Cada um vem com líderes, equipe, funções e campos da escala.
   */
  async listarParaGestao(usuario) {
    const admin = usuario?.tipo === USER_TYPES.ADMIN;
    let ministerios = await MinisterioModel.getAll(admin);
    if (!admin) {
      const meus = new Set((await MinisterioModel.getMinisteriosByUsuario(usuario.id_usuario)).map((m) => Number(m.id_ministerio)));
      ministerios = ministerios.filter((m) => meus.has(Number(m.id_ministerio)));
    }
    const ids = ministerios.map((m) => m.id_ministerio);
    if (!ids.length) return [];
    const [lideres, equipe, estruturas, paralelismos] = await Promise.all([
      knex("ministerio_lider as ml").join("usuario as u", "u.id_usuario", "ml.id_usuario")
        .whereIn("ml.id_ministerio", ids).select("ml.id_ministerio", "u.id_usuario", "u.nome").orderBy("u.nome"),
      knex("usuario_ministerio as um").join("usuario as u", "u.id_usuario", "um.id_usuario")
        .whereIn("um.id_ministerio", ids).where("u.ativo", true).select("um.id_ministerio", "u.id_usuario", "u.nome").orderBy("u.nome"),
      EstruturaMinisterioService.porMinisterios(ids),
      MinisterioModel.listarMapaParalelismos(),
    ]);
    const de = (lista, id) => lista.filter((r) => Number(r.id_ministerio) === Number(id)).map(({ id_usuario, nome }) => ({ id_usuario, nome }));
    return ministerios.map((m) => {
      const e = estruturas.get(Number(m.id_ministerio)) || { funcoes: [], campos: [] };
      return {
        ...m,
        ativo: !!m.ativo,
        lideres: de(lideres, m.id_ministerio),
        equipe: de(equipe, m.id_ministerio),
        funcoes: e.funcoes.filter((f) => f.ativo),
        campos: e.campos,
        id_paralelismos: paralelismos[m.id_ministerio] || [],
      };
    });
  },

  /** Usuários ativos (só id e nome) para montar a equipe de um ministério */
  async listarPessoas() {
    return knex("usuario").where("ativo", true).select("id_usuario", "nome", "tipo").orderBy("nome");
  },

  _parseId(id) {
    const parsed = Number(id);
    if (isNaN(parsed) || parsed <= 0) throw new ValidationError("ID inválido");
    return parsed;
  },
};

export default MinisterioService;
