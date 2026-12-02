/**
 * O WhatsApp deixou de ser usado pelo sistema (avisos e confirmação do número).
 *  - usuario.telefone_verificado_em / whatsapp_dispensado_em não são mais lidos nem gravados;
 *  - verificacao_contato guarda só códigos de e-mail.
 * O telefone continua sendo um dado de contato do cadastro (usuario.telefone).
 * @param { import("knex").Knex } knex
 */
exports.up = async (knex) => {
  await knex("verificacao_contato").where({ canal: "whatsapp" }).del();
  await knex.raw("ALTER TABLE verificacao_contato MODIFY canal ENUM('email') NOT NULL");
  await knex.schema.alterTable("usuario", (t) => {
    t.dropColumn("telefone_verificado_em");
    t.dropColumn("whatsapp_dispensado_em");
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable("usuario", (t) => {
    t.datetime("telefone_verificado_em").nullable();
    t.datetime("whatsapp_dispensado_em").nullable();
  });
  await knex.raw("ALTER TABLE verificacao_contato MODIFY canal ENUM('email','whatsapp') NOT NULL");
};
