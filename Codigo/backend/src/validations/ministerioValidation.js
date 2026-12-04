import Joi from "joi";

export const createMinisterioSchema = Joi.object({
  nome: Joi.string().min(1).max(150).required().messages({
    "string.empty": "Nome é obrigatório",
    "string.max": "Nome deve ter no máximo 150 caracteres",
  }),
  descricao: Joi.string().max(2000).allow("").optional(),
  ativo: Joi.boolean().default(true),
  ordem: Joi.number().integer().min(0).default(0),
  id_lideres: Joi.array().items(Joi.number().integer().positive()).default([]),
  id_paralelismos: Joi.array().items(Joi.number().integer().positive()).default([]),
});

export const updateMinisterioSchema = Joi.object({
  nome: Joi.string().min(1).max(150).messages({
    "string.max": "Nome deve ter no máximo 150 caracteres",
  }),
  descricao: Joi.string().max(2000).allow("").optional(),
  ativo: Joi.boolean(),
  ordem: Joi.number().integer().min(0),
  id_lideres: Joi.array().items(Joi.number().integer().positive()),
  id_paralelismos: Joi.array().items(Joi.number().integer().positive()),
});

/** Funções e campos da escala configurados para o ministério */
export const estruturaMinisterioSchema = Joi.object({
  funcoes: Joi.array()
    .max(40)
    .items(
      Joi.object({
        id_ministerio_funcao: Joi.number().integer().positive().allow(null),
        nome: Joi.string().trim().min(1).max(80).required().messages({ "string.empty": "Toda função precisa de um nome" }),
        vagas: Joi.number().integer().min(1).max(99).allow(null, ""),
      }).unknown(true)
    )
    .required(),
  campos: Joi.array()
    .max(20)
    .items(
      Joi.object({
        id_ministerio_campo: Joi.number().integer().positive().allow(null),
        rotulo: Joi.string().trim().min(1).max(80).required().messages({ "string.empty": "Todo campo precisa de um nome" }),
        tipo: Joi.string().valid("texto", "texto_longo", "lista").required(),
        opcoes: Joi.array().max(30).items(Joi.string().trim().max(80).allow("")).default([]),
      }).unknown(true)
    )
    .required(),
});
