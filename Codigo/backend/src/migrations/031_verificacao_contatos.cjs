/**
 * Verificação de e-mail e WhatsApp por código.
 *  - usuario.email_verificado_em / telefone_verificado_em: quando a pessoa confirmou que o contato é dela
 *    (zera sozinho se o contato mudar);
 *  - usuario.whatsapp_dispensado_em: a pessoa declarou que não usa WhatsApp (a secretaria vê);
 *  - verificacao_contato: códigos enviados. Guarda só o hash do código, nunca o código.
 * Quem já tem conta começa sem nada verificado e confirma no próximo acesso.
 * @param { import("knex").Knex } knex
 */
exports.up = async (knex) => {
  await knex.schema.alterTable("usuario", (t) => {
    t.datetime("email_verificado_em").nullable();
    t.datetime("telefone_verificado_em").nullable();
    t.datetime("whatsapp_dispensado_em").nullable();
  });

  await knex.schema.createTable("verificacao_contato", (t) => {
    t.increments("id").primary();
    t.integer("id_usuario").unsigned().notNullable().references("usuario.id_usuario").onDelete("CASCADE");
    t.enu("canal", ["email", "whatsapp"]).notNullable();
    /** Para onde o código foi (e-mail ou número E.164): o código só vale para esse destino */
    t.string("destino", 255).notNullable();
    t.string("codigo_hash", 64).notNullable();
    t.datetime("expira_em").notNullable();
    t.tinyint("tentativas").unsigned().notNullable().defaultTo(0);
    t.datetime("usado_em").nullable();
    t.datetime("invalidado_em").nullable();
    t.string("ip", 45).nullable();
    t.datetime("criado_em").notNullable().defaultTo(knex.fn.now());
    t.index(["id_usuario", "canal", "criado_em"], "idx_verif_usuario_canal");
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists("verificacao_contato");
  await knex.schema.alterTable("usuario", (t) => {
    t.dropColumn("email_verificado_em");
    t.dropColumn("telefone_verificado_em");
    t.dropColumn("whatsapp_dispensado_em");
  });
};
