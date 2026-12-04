import knex from "../database/index.js";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/AppError.js";
import { USER_TYPES } from "../utils/constants.js";

/**
 * Estrutura de cada ministério para a escala, configurada pela liderança (nada fixo no código):
 *  - funções (Louvor: Vocal, Bateria…; Mídia: Story, Fotos…), cada uma com vagas por evento;
 *  - campos extras preenchidos ao escalar (Louvor: Músicas, Tom…);
 *  - ajustes de um evento (esconder uma função ou mudar as vagas só ali).
 *
 * A escala grava a função escolhida em detalhes.funcao = chave da função. A chave não muda ao
 * renomear, então escalas antigas continuam apontando para a função certa.
 */

export const TIPOS_CAMPO = Object.freeze(["texto", "texto_longo", "lista"]);
const MAX_FUNCOES = 40;
const MAX_CAMPOS = 20;
const MAX_OPCOES = 30;

function lerJson(t) {
  if (!t) return null;
  if (typeof t === "object") return t;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

/** "Câmera 1" → "camera_1" (identificador estável da função/campo) */
export function gerarChave(texto) {
  const base = String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
  return base || "item";
}

function chaveUnica(texto, usadas) {
  const base = gerarChave(texto);
  let chave = base;
  for (let i = 2; usadas.has(chave); i += 1) chave = `${base}_${i}`;
  usadas.add(chave);
  return chave;
}

const vagasValidas = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new ValidationError("As vagas precisam ser um número de 1 a 99 (ou vazio = sem limite).");
  return n;
};

const funcaoPublica = (f) => ({
  id_ministerio_funcao: f.id_ministerio_funcao,
  chave: f.chave,
  nome: f.nome,
  vagas: f.vagas ?? null,
  ordem: f.ordem,
  ativo: !!f.ativo,
});

const campoPublico = (c) => ({
  id_ministerio_campo: c.id_ministerio_campo,
  chave: c.chave,
  rotulo: c.rotulo,
  tipo: c.tipo,
  opcoes: c.tipo === "lista" ? lerJson(c.opcoes) || [] : [],
  ordem: c.ordem,
});

const EstruturaMinisterioService = {
  /** Admin edita qualquer ministério; líder, só os que lidera */
  async podeEditar(usuario, idMinisterio) {
    if (!usuario) return false;
    if (usuario.tipo === USER_TYPES.ADMIN) return true;
    if (usuario.tipo !== USER_TYPES.LEADER) return false;
    const row = await knex("ministerio_lider")
      .where({ id_usuario: usuario.id_usuario, id_ministerio: Number(idMinisterio) })
      .first();
    return !!row;
  },

  async exigirEdicao(usuario, idMinisterio) {
    const m = await knex("ministerio").where("id_ministerio", Number(idMinisterio)).first("id_ministerio");
    if (!m) throw new NotFoundError("Ministério não encontrado");
    if (!(await this.podeEditar(usuario, idMinisterio))) {
      throw new ForbiddenError("Você só pode alterar os ministérios que lidera.");
    }
  },

  /**
   * Funções (todas, inclusive arquivadas) e campos ativos de vários ministérios.
   * @returns {Promise<Map<number, { funcoes: object[], campos: object[] }>>}
   */
  async porMinisterios(ids) {
    const unicos = [...new Set((ids || []).filter((i) => i != null).map(Number))];
    const mapa = new Map(unicos.map((id) => [id, { funcoes: [], campos: [] }]));
    if (!unicos.length) return mapa;
    const [funcoes, campos] = await Promise.all([
      knex("ministerio_funcao").whereIn("id_ministerio", unicos).orderBy("ordem").orderBy("id_ministerio_funcao"),
      knex("ministerio_campo").whereIn("id_ministerio", unicos).where("ativo", true).orderBy("ordem").orderBy("id_ministerio_campo"),
    ]);
    for (const f of funcoes) mapa.get(Number(f.id_ministerio))?.funcoes.push(funcaoPublica(f));
    for (const c of campos) mapa.get(Number(c.id_ministerio))?.campos.push(campoPublico(c));
    return mapa;
  },

  /** Estrutura de todos os ministérios ativos (para montar formulários e rótulos da escala) */
  async listarTodas() {
    const ministerios = await knex("ministerio").where("ativo", true).select("id_ministerio", "nome").orderBy("nome");
    const mapa = await this.porMinisterios(ministerios.map((m) => m.id_ministerio));
    return ministerios.map((m) => ({ ...m, ...mapa.get(Number(m.id_ministerio)) }));
  },

  async obter(idMinisterio) {
    const mapa = await this.porMinisterios([idMinisterio]);
    return mapa.get(Number(idMinisterio)) || { funcoes: [], campos: [] };
  },

  /**
   * Substitui as funções e campos do ministério pelo que veio da tela.
   * O que sumiu da lista: apagado se nunca foi usado; arquivado se já está em alguma escala.
   */
  async salvar(idMinisterio, { funcoes = [], campos = [] }, usuario) {
    const id = Number(idMinisterio);
    await this.exigirEdicao(usuario, id);
    if (!Array.isArray(funcoes) || !Array.isArray(campos)) throw new ValidationError("Dados inválidos.");
    if (funcoes.length > MAX_FUNCOES) throw new ValidationError(`No máximo ${MAX_FUNCOES} funções por ministério.`);
    if (campos.length > MAX_CAMPOS) throw new ValidationError(`No máximo ${MAX_CAMPOS} campos por ministério.`);

    const nomesF = funcoes.map((f) => String(f?.nome || "").trim());
    if (nomesF.some((n) => !n)) throw new ValidationError("Toda função precisa de um nome.");
    if (nomesF.some((n) => n.length > 80)) throw new ValidationError("O nome da função pode ter até 80 caracteres.");
    if (new Set(nomesF.map((n) => n.toLowerCase())).size !== nomesF.length) {
      throw new ValidationError("Há duas funções com o mesmo nome.");
    }
    const rotulos = campos.map((c) => String(c?.rotulo || "").trim());
    if (rotulos.some((r) => !r)) throw new ValidationError("Todo campo precisa de um nome.");
    if (rotulos.some((r) => r.length > 80)) throw new ValidationError("O nome do campo pode ter até 80 caracteres.");
    if (new Set(rotulos.map((r) => r.toLowerCase())).size !== rotulos.length) {
      throw new ValidationError("Há dois campos com o mesmo nome.");
    }
    const camposNormalizados = campos.map((c, i) => {
      const tipo = TIPOS_CAMPO.includes(c?.tipo) ? c.tipo : "texto";
      let opcoes = [];
      if (tipo === "lista") {
        opcoes = [...new Set((Array.isArray(c.opcoes) ? c.opcoes : []).map((o) => String(o || "").trim().slice(0, 80)).filter(Boolean))];
        if (opcoes.length < 2) throw new ValidationError(`O campo "${rotulos[i]}" é uma lista: coloque pelo menos 2 opções.`);
        if (opcoes.length > MAX_OPCOES) throw new ValidationError(`O campo "${rotulos[i]}" pode ter até ${MAX_OPCOES} opções.`);
      }
      return { id: Number(c?.id_ministerio_campo) || null, rotulo: rotulos[i], tipo, opcoes };
    });
    const funcoesNormalizadas = funcoes.map((f, i) => ({
      id: Number(f?.id_ministerio_funcao) || null,
      nome: nomesF[i],
      vagas: vagasValidas(f?.vagas),
    }));

    await knex.transaction(async (trx) => {
      // ---- Funções ----
      const atuaisF = await trx("ministerio_funcao").where("id_ministerio", id);
      const porIdF = new Map(atuaisF.map((f) => [f.id_ministerio_funcao, f]));
      const chavesF = new Set(atuaisF.map((f) => f.chave));
      const mantidasF = new Set();
      for (const [i, f] of funcoesNormalizadas.entries()) {
        const existente = f.id ? porIdF.get(f.id) : null;
        if (f.id && !existente) throw new ValidationError("Uma das funções não pertence a este ministério.");
        if (existente) {
          mantidasF.add(existente.id_ministerio_funcao);
          await trx("ministerio_funcao")
            .where("id_ministerio_funcao", existente.id_ministerio_funcao)
            .update({ nome: f.nome, vagas: f.vagas, ordem: i + 1, ativo: true });
        } else {
          // Mesma função recriada com o nome de uma arquivada: reaproveita (as escalas antigas voltam a casar)
          const arquivada = atuaisF.find((a) => !a.ativo && !mantidasF.has(a.id_ministerio_funcao) && a.nome.toLowerCase() === f.nome.toLowerCase());
          if (arquivada) {
            mantidasF.add(arquivada.id_ministerio_funcao);
            await trx("ministerio_funcao")
              .where("id_ministerio_funcao", arquivada.id_ministerio_funcao)
              .update({ nome: f.nome, vagas: f.vagas, ordem: i + 1, ativo: true });
          } else {
            await trx("ministerio_funcao").insert({
              id_ministerio: id, chave: chaveUnica(f.nome, chavesF), nome: f.nome, vagas: f.vagas, ordem: i + 1,
            });
          }
        }
      }
      const removidasF = atuaisF.filter((f) => !mantidasF.has(f.id_ministerio_funcao) && f.ativo);
      if (removidasF.length) {
        const emUso = await this._chavesEmUso(trx, id);
        for (const f of removidasF) {
          if (emUso.has(f.chave)) {
            await trx("ministerio_funcao").where("id_ministerio_funcao", f.id_ministerio_funcao).update({ ativo: false });
          } else {
            await trx("ministerio_funcao").where("id_ministerio_funcao", f.id_ministerio_funcao).del();
          }
        }
      }

      // ---- Campos ----
      const atuaisC = await trx("ministerio_campo").where("id_ministerio", id);
      const porIdC = new Map(atuaisC.map((c) => [c.id_ministerio_campo, c]));
      const chavesC = new Set([...atuaisC.map((c) => c.chave), "funcao", "observacoes"]);
      const mantidosC = new Set();
      for (const [i, c] of camposNormalizados.entries()) {
        const existente = c.id ? porIdC.get(c.id) : null;
        if (c.id && !existente) throw new ValidationError("Um dos campos não pertence a este ministério.");
        const dados = { rotulo: c.rotulo, tipo: c.tipo, opcoes: c.tipo === "lista" ? JSON.stringify(c.opcoes) : null, ordem: i + 1, ativo: true };
        if (existente) {
          mantidosC.add(existente.id_ministerio_campo);
          await trx("ministerio_campo").where("id_ministerio_campo", existente.id_ministerio_campo).update(dados);
        } else {
          await trx("ministerio_campo").insert({ id_ministerio: id, chave: chaveUnica(c.rotulo, chavesC), ...dados });
        }
      }
      // Campo tirado: só some do formulário (o que já foi preenchido continua guardado na escala)
      const removidosC = atuaisC.filter((c) => !mantidosC.has(c.id_ministerio_campo)).map((c) => c.id_ministerio_campo);
      if (removidosC.length) await trx("ministerio_campo").whereIn("id_ministerio_campo", removidosC).update({ ativo: false });
    });

    return this.obter(id);
  },

  /** Chaves de função gravadas em alguma escala deste ministério */
  async _chavesEmUso(trx, idMinisterio) {
    const rows = await trx("escala_atribuicao as t")
      .join("escala_area as a", "a.id_escala_area", "t.id_escala_area")
      .where("a.id_ministerio", idMinisterio)
      .whereNotNull("t.detalhes")
      .pluck("t.detalhes");
    const usadas = new Set();
    for (const r of rows) {
      const d = lerJson(r);
      if (d?.funcao) usadas.add(String(d.funcao));
    }
    return usadas;
  },

  /**
   * Junta às áreas da escala as funções que valem NAQUELE evento (padrão do ministério + ajustes)
   * e os campos do formulário. Cada área recebe:
   *  - funcoes: as que aparecem no evento, na ordem, com as vagas do evento;
   *  - funcoes_todas: todas (inclusive escondidas/arquivadas), para dar nome a escalas antigas;
   *  - campos: campos extras do ministério.
   */
  async anexarAsAreas(areas) {
    const lista = areas || [];
    if (!lista.length) return lista;
    const mapa = await this.porMinisterios(lista.map((a) => a.id_ministerio));
    const idsAreas = lista.map((a) => a.id_escala_area).filter(Boolean);
    const ajustes = idsAreas.length
      ? await knex("escala_area_funcao").whereIn("id_escala_area", idsAreas)
      : [];
    const ajustesPorArea = new Map();
    for (const a of ajustes) {
      if (!ajustesPorArea.has(a.id_escala_area)) ajustesPorArea.set(a.id_escala_area, new Map());
      ajustesPorArea.get(a.id_escala_area).set(a.id_ministerio_funcao, a);
    }
    return lista.map((area) => {
      const estrutura = area.id_ministerio != null ? mapa.get(Number(area.id_ministerio)) : null;
      const todas = estrutura?.funcoes || [];
      const doEvento = ajustesPorArea.get(area.id_escala_area) || new Map();
      const funcoes = todas
        .filter((f) => f.ativo && !doEvento.get(f.id_ministerio_funcao)?.oculta)
        .map((f) => {
          const ajuste = doEvento.get(f.id_ministerio_funcao);
          return { ...f, vagas_padrao: f.vagas, vagas: ajuste && ajuste.vagas != null ? ajuste.vagas : f.vagas, ajustada: !!ajuste };
        });
      return {
        ...area,
        funcoes,
        funcoes_todas: todas.map((f) => ({ ...f, oculta_no_evento: !!doEvento.get(f.id_ministerio_funcao)?.oculta })),
        campos: estrutura?.campos || [],
      };
    });
  },

  /** Vagas que valem numa área do evento: { chave: vagas } (só as funções com limite) */
  async limitesDaArea(idArea) {
    const area = await knex("escala_area").where("id_escala_area", Number(idArea)).first();
    if (!area) return {};
    const [comFuncoes] = await this.anexarAsAreas([area]);
    const limites = {};
    for (const f of comFuncoes.funcoes) if (f.vagas != null) limites[f.chave] = f.vagas;
    return limites;
  },

  /**
   * Ajusta as funções de um evento (área): esconder funções que não vão ter, ou mudar as vagas.
   * @param {{ id_ministerio_funcao: number, vagas?: number|null, oculta?: boolean }[]} ajustes
   */
  async ajustarArea(idArea, ajustes, usuario) {
    const area = await knex("escala_area").where("id_escala_area", Number(idArea)).first();
    if (!area) throw new NotFoundError("Área não encontrada");
    if (!area.id_ministerio) throw new ValidationError("Esta área não está ligada a um ministério.");
    await this.exigirEdicao(usuario, area.id_ministerio);
    if (!Array.isArray(ajustes)) throw new ValidationError("Dados inválidos.");

    const funcoes = await knex("ministerio_funcao").where("id_ministerio", area.id_ministerio);
    const porId = new Map(funcoes.map((f) => [f.id_ministerio_funcao, f]));
    const linhas = [];
    for (const a of ajustes) {
      const f = porId.get(Number(a?.id_ministerio_funcao));
      if (!f) throw new ValidationError("Uma das funções não pertence a este ministério.");
      const oculta = !!a.oculta;
      const vagas = vagasValidas(a.vagas);
      // Igual ao padrão do ministério: não precisa guardar ajuste
      if (!oculta && (vagas === null || vagas === f.vagas)) continue;
      linhas.push({ id_escala_area: area.id_escala_area, id_ministerio_funcao: f.id_ministerio_funcao, oculta, vagas: oculta ? null : vagas });
    }

    // Não esconder uma função que já tem gente escalada
    const ocultas = linhas.filter((l) => l.oculta).map((l) => porId.get(l.id_ministerio_funcao));
    if (ocultas.length) {
      const atribs = await knex("escala_atribuicao").where("id_escala_area", area.id_escala_area).pluck("detalhes");
      const usadas = new Set(atribs.map((d) => lerJson(d)?.funcao).filter(Boolean).map(String));
      const comGente = ocultas.find((f) => usadas.has(f.chave));
      if (comGente) {
        throw new ValidationError(`"${comGente.nome}" já tem gente escalada neste evento. Tire as pessoas antes de esconder a função.`);
      }
    }

    await knex.transaction(async (trx) => {
      await trx("escala_area_funcao").where("id_escala_area", area.id_escala_area).del();
      if (linhas.length) await trx("escala_area_funcao").insert(linhas);
    });
    const [comFuncoes] = await this.anexarAsAreas([area]);
    return { funcoes: comFuncoes.funcoes, funcoes_todas: comFuncoes.funcoes_todas };
  },
};

export default EstruturaMinisterioService;
