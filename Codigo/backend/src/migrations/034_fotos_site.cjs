/**
 * Fotos do site trocadas pela administração (tela "Fotos do site").
 *  - site_foto: a foto em uso em cada lugar do site (sem linha = foto original do sistema);
 *  - site_foto_historico: fotos usadas antes, para voltar atrás (as mais recentes de cada lugar).
 * foco_x/foco_y (0–100) = ponto de interesse da foto (rostos): define o enquadramento no
 * computador e no celular.
 * @param { import("knex").Knex } knex
 */
exports.up = async (knex) => {
  await knex.schema.createTable("site_foto", (t) => {
    t.string("chave", 60).primary();
    t.string("arquivo", 255).notNullable();
    t.tinyint("foco_x").unsigned().notNullable().defaultTo(50);
    t.tinyint("foco_y").unsigned().notNullable().defaultTo(50);
    t.string("descricao", 200).nullable();
    t.integer("atualizado_por").unsigned().nullable().references("usuario.id_usuario").onDelete("SET NULL");
    t.datetime("atualizado_em").notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable("site_foto_historico", (t) => {
    t.increments("id").primary();
    t.string("chave", 60).notNullable();
    t.string("arquivo", 255).notNullable();
    t.tinyint("foco_x").unsigned().notNullable().defaultTo(50);
    t.tinyint("foco_y").unsigned().notNullable().defaultTo(50);
    t.string("descricao", 200).nullable();
    t.integer("criado_por").unsigned().nullable().references("usuario.id_usuario").onDelete("SET NULL");
    t.datetime("usada_ate").notNullable().defaultTo(knex.fn.now());
    t.index(["chave", "usada_ate"], "idx_site_foto_hist");
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists("site_foto_historico");
  await knex.schema.dropTableIfExists("site_foto");
};
