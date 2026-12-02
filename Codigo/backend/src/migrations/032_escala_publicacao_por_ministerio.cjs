/**
 * Publicação da escala por ministério + avisos em espera.
 *  - escala_area.publicada_em: quando a liderança publicou aquela área (ministério) naquele evento.
 *    Área sem data = rascunho (só a liderança vê, ninguém é avisado). Quem já estava publicado
 *    continua publicado (preenchido abaixo).
 *  - escala_aviso_pendente: mudanças em áreas JÁ publicadas que ainda não foram avisadas por WhatsApp.
 *    A liderança envia todas de uma vez ("Enviar avisos"), uma mensagem por pessoa.
 *    existia_antes: a pessoa já estava na escala do evento quando a primeira mudança aconteceu
 *    (define se o aviso é "você foi escalado(a)" ou "sua participação mudou").
 * @param { import("knex").Knex } knex
 */
exports.up = async (knex) => {
  await knex.schema.alterTable("escala_area", (t) => {
    t.datetime("publicada_em").nullable();
  });

  // Quem já estava publicado ou concluído continua visível para todos
  await knex.raw(`
    UPDATE escala_area ar
    JOIN escala_evento e ON e.id_escala_evento = ar.id_escala_evento
    SET ar.publicada_em = NOW()
    WHERE e.status IN ('publicada', 'concluida')
  `);

  await knex.schema.createTable("escala_aviso_pendente", (t) => {
    t.increments("id").primary();
    t.integer("id_usuario").unsigned().notNullable().references("usuario.id_usuario").onDelete("CASCADE");
    t.integer("id_escala_evento").unsigned().notNullable().references("escala_evento.id_escala_evento").onDelete("CASCADE");
    t.boolean("existia_antes").notNullable().defaultTo(true);
    t.datetime("criado_em").notNullable().defaultTo(knex.fn.now());
    t.datetime("atualizado_em").notNullable().defaultTo(knex.fn.now());
    t.unique(["id_usuario", "id_escala_evento"]);
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists("escala_aviso_pendente");
  await knex.schema.alterTable("escala_area", (t) => {
    t.dropColumn("publicada_em");
  });
};
