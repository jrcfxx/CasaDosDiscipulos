/**
 * Teste de integração: rascunho → publicar por ministério → avisos em espera → enviar.
 * Usa o banco de DESENVOLVIMENTO, cria tudo com prefixo "TESTE" e apaga no final.
 * Uso: node scripts/testEscalaPublicacao.js
 */
import knex from "../src/database/index.js";
import EscalaService from "../src/services/EscalaService.js";
import WhatsAppService from "../src/services/WhatsAppService.js";
import { USER_TYPES } from "../src/utils/constants.js";

if (process.env.NODE_ENV === "production") {
  console.error("Não rode este teste em produção.");
  process.exit(1);
}
WhatsAppService.estaConfigurado = () => false; // nunca envia de verdade

const ADMIN = USER_TYPES.ADMIN;
const MEMBER = USER_TYPES.MEMBER;
const LEADER = USER_TYPES.LEADER;
let falhas = 0;
const ok = (c, m) => {
  console.log(`${c ? "OK  " : "FAIL"} ${m}`);
  if (!c) falhas += 1;
};
const erro = async (fn) => {
  try {
    await fn();
    return null;
  } catch (e) {
    return e;
  }
};
const eventos = [];
const vinculos = [];
const lideres = [];

async function main() {
  const admin = await knex("usuario").where({ tipo: ADMIN, ativo: true }).first();
  const mins = await knex("ministerio").where({ ativo: true }).orderBy("id_ministerio").limit(2);
  const pessoas = await knex("usuario").where({ ativo: true }).whereNot("id_usuario", admin.id_usuario).limit(3);
  const membro = await knex("usuario").where({ tipo: MEMBER, ativo: true }).first();
  const lider = await knex("usuario").where({ tipo: LEADER, ativo: true }).first();
  if (!admin || mins.length < 2 || pessoas.length < 3 || !membro) throw new Error("Precisa de seed (admin, 2 ministérios, pessoas, membro)");
  const [p1, p2, p3] = pessoas;
  for (const p of [p1, p2, p3].filter(Boolean)) {
    for (const m of mins) {
      if (!(await knex("usuario_ministerio").where({ id_usuario: p.id_usuario, id_ministerio: m.id_ministerio }).first())) {
        await knex("usuario_ministerio").insert({ id_usuario: p.id_usuario, id_ministerio: m.id_ministerio });
        vinculos.push({ id_usuario: p.id_usuario, id_ministerio: m.id_ministerio });
      }
    }
  }
  // Líder de teste só do ministério A
  if (lider) {
    if (!(await knex("ministerio_lider").where({ id_usuario: lider.id_usuario, id_ministerio: mins[0].id_ministerio }).first())) {
      await knex("ministerio_lider").insert({ id_usuario: lider.id_usuario, id_ministerio: mins[0].id_ministerio });
      lideres.push({ id_usuario: lider.id_usuario, id_ministerio: mins[0].id_ministerio });
    }
    if (!(await knex("usuario_ministerio").where({ id_usuario: lider.id_usuario, id_ministerio: mins[0].id_ministerio }).first())) {
      await knex("usuario_ministerio").insert({ id_usuario: lider.id_usuario, id_ministerio: mins[0].id_ministerio });
      vinculos.push({ id_usuario: lider.id_usuario, id_ministerio: mins[0].id_ministerio });
    }
  }

  // 1) Evento novo nasce como rascunho, com áreas em rascunho
  const ev = await EscalaService.createEvento(
    { titulo: "TESTE publicação", data_hora: new Date(2032, 0, 4, 19, 0, 0), data_hora_fim: "2032-01-04 21:00:00", id_ministerios: mins.map((m) => m.id_ministerio) },
    admin.id_usuario,
    ADMIN
  );
  eventos.push(ev.id_escala_evento);
  ok(ev.status === "rascunho", `evento novo nasce como rascunho (${ev.status})`);
  const areas = await knex("escala_area").where("id_escala_evento", ev.id_escala_evento).orderBy("id_escala_area");
  const areaA = areas.find((a) => a.id_ministerio === mins[0].id_ministerio);
  const areaB = areas.find((a) => a.id_ministerio === mins[1].id_ministerio);
  ok(areas.every((a) => !a.publicada_em), "áreas novas ficam em rascunho");

  // 2) Escalar em rascunho: sem aviso em espera
  await EscalaService.addAtribuicao(areaA.id_escala_area, p1.id_usuario, admin.id_usuario, ADMIN, {});
  await EscalaService.addAtribuicao(areaB.id_escala_area, p2.id_usuario, admin.id_usuario, ADMIN, {});
  let pend = await EscalaService.listarAvisosPendentes();
  ok(!pend.pessoas.some((x) => [p1.id_usuario, p2.id_usuario].includes(x.id_usuario)), "escalar em rascunho não gera aviso");

  // 3) Resumo e publicação só do ministério A
  const resumo = await EscalaService.resumoPublicacao({ idsEventos: [ev.id_escala_evento], idsMinisterios: [mins[0].id_ministerio] }, admin.id_usuario, ADMIN);
  ok(resumo.totalAreas === 1 && resumo.totalPessoas === 1, `resumo: 1 área, 1 pessoa (${resumo.totalAreas}/${resumo.totalPessoas})`);
  const r = await EscalaService.publicarEscala({ idsEventos: [ev.id_escala_evento], idsMinisterios: [mins[0].id_ministerio] }, admin.id_usuario, ADMIN);
  ok(r.areas === 1 && r.pessoas === 1, "publicou só o ministério A");
  const aposA = await knex("escala_area").where("id_escala_evento", ev.id_escala_evento);
  ok(aposA.find((a) => a.id_escala_area === areaA.id_escala_area).publicada_em && !aposA.find((a) => a.id_escala_area === areaB.id_escala_area).publicada_em, "B continua em rascunho");

  // 4) Membro vê só o que foi publicado
  const visao = await EscalaService.getVisualizacaoDia("2032-01-04", membro.id_usuario, MEMBER);
  const evM = visao.dados.eventos.find((e) => e.id === ev.id_escala_evento);
  const nomesM = Object.values(evM?.instrumentos || {}).map((s) => s.areaNome);
  ok(evM && nomesM.includes(areaA.nome) && !nomesM.includes(areaB.nome), `membro vê só a área publicada (${nomesM.join(",")})`);
  const completoM = await EscalaService.getEventoCompleto(ev.id_escala_evento, membro.id_usuario, MEMBER);
  ok(completoM.areas.length === 1, "membro abre o evento e vê só a área publicada");

  // 5) Mudança em área publicada fica em espera (e junta várias mudanças)
  await EscalaService.addAtribuicao(areaA.id_escala_area, p3.id_usuario, admin.id_usuario, ADMIN, {});
  pend = await EscalaService.listarAvisosPendentes();
  let item = pend.pessoas.find((x) => x.id_usuario === p3.id_usuario);
  ok(item?.itens[0]?.tipo === "nova", "pessoa nova aparece como 'nova' nos avisos em espera");
  const atrib2 = await knex("escala_atribuicao").where({ id_escala_area: areaA.id_escala_area, id_usuario: p3.id_usuario }).first();
  await EscalaService.removeAtribuicao(atrib2.id_escala_atribuicao, admin.id_usuario, ADMIN);
  pend = await EscalaService.listarAvisosPendentes();
  ok(!pend.pessoas.some((x) => x.id_usuario === p3.id_usuario), "entrou e saiu: nada a avisar");
  await EscalaService.addAtribuicao(areaA.id_escala_area, p3.id_usuario, admin.id_usuario, ADMIN, {});
  const atrib1 = await knex("escala_atribuicao").where({ id_escala_area: areaA.id_escala_area, id_usuario: p1.id_usuario }).first();
  await EscalaService.removeAtribuicao(atrib1.id_escala_atribuicao, admin.id_usuario, ADMIN);
  pend = await EscalaService.listarAvisosPendentes();
  ok(pend.pessoas.find((x) => x.id_usuario === p1.id_usuario)?.itens[0]?.tipo === "removida", "quem já estava e saiu aparece como 'removida'");

  // 6) Enviar avisos: limpa a fila e cria o sino
  const antes = Number((await knex("notificacao").where({ id_escala_evento: ev.id_escala_evento }).count({ n: "*" }))[0].n);
  const env = await EscalaService.enviarAvisosPendentes();
  const depois = Number((await knex("notificacao").where({ id_escala_evento: ev.id_escala_evento }).count({ n: "*" }))[0].n);
  ok(env.pessoas >= 2 && depois - antes >= 2, `enviar avisos notifica as pessoas (${env.pessoas}; sino +${depois - antes})`);
  pend = await EscalaService.listarAvisosPendentes();
  ok(!pend.pessoas.some((x) => [p1.id_usuario, p3.id_usuario].includes(x.id_usuario)), "fila de espera esvaziada");

  // 7) Líder só publica o seu ministério
  if (lider) {
    const eB = await erro(() => EscalaService.publicarEscala({ idsEventos: [ev.id_escala_evento], idsMinisterios: [mins[1].id_ministerio] }, lider.id_usuario, LEADER));
    const rl = await EscalaService.resumoPublicacao({ idsEventos: [ev.id_escala_evento] }, lider.id_usuario, LEADER);
    ok(!eB && rl.totalAreas === 0, "líder não publica o ministério dos outros (nada no escopo dele)");
  }
  const eM = await erro(() => EscalaService.publicarEscala({ idsEventos: [ev.id_escala_evento] }, membro.id_usuario, MEMBER));
  ok(eM?.statusCode === 403, "membro não publica");

  // 8) Publicar o resto
  const r2 = await EscalaService.publicarEvento(ev.id_escala_evento, admin.id_usuario, ADMIN);
  const todas = await knex("escala_area").where("id_escala_evento", ev.id_escala_evento);
  ok(todas.every((a) => a.publicada_em), "publicar o evento publica as áreas restantes");
  void r2;
}

main()
  .catch((e) => {
    console.error(e);
    falhas += 1;
  })
  .finally(async () => {
    try {
      if (eventos.length) await knex("escala_evento").whereIn("id_escala_evento", eventos).del();
      for (const v of vinculos) await knex("usuario_ministerio").where(v).del();
      for (const l of lideres) await knex("ministerio_lider").where(l).del();
    } catch (e) {
      console.error("limpeza:", e.message);
    }
    await knex.destroy();
    console.log(falhas ? `\n${falhas} falha(s)` : "\nTodos os testes passaram.");
    process.exit(falhas ? 1 : 0);
  });
