/**
 * Funções e campos da escala configurados por ministério (nada fixo no código).
 * Cria tudo com sufixo próprio e apaga no fim. Uso: node scripts/testEscalaValidacao.js
 */
import knex from "../src/database/index.js";
import EscalaService from "../src/services/EscalaService.js";
import EstruturaMinisterioService, { gerarChave } from "../src/services/EstruturaMinisterioService.js";
import MinisterioService from "../src/services/MinisterioService.js";
import { USER_TYPES } from "../src/utils/constants.js";

if (process.env.NODE_ENV === "production") {
  console.error("Não rode este teste em produção.");
  process.exit(1);
}

let falhas = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "OK  " : "FAIL"} ${msg}`);
  if (!cond) falhas += 1;
};
const erroDe = async (fn) => {
  try {
    await fn();
    return null;
  } catch (e) {
    return e;
  }
};

const sufixo = Date.now();
const ADMIN = USER_TYPES.ADMIN;
const criados = { usuarios: [], eventos: [], ministerios: [] };

async function usuario(nome, tipo = "membro") {
  const [id] = await knex("usuario").insert({
    nome: `${nome} ${sufixo}`, email: `estr.${nome.toLowerCase()}.${sufixo}@exemplo.com`, senha: "x", tipo, ativo: true, lider_celula: false,
  });
  criados.usuarios.push(id);
  return id;
}
async function ministerio(nome) {
  const [id] = await knex("ministerio").insert({ nome: `${nome} ${sufixo}`, ativo: true, ordem: 999 });
  criados.ministerios.push(id);
  return id;
}

async function main() {
  ok(gerarChave("Câmera 1") === "camera_1", "chave da função: sem acento, minúscula (Câmera 1 → camera_1)");

  const admin = await usuario("Admin", ADMIN);
  const lider = await usuario("Lider", USER_TYPES.LEADER);
  const ana = await usuario("Ana");
  const bia = await usuario("Bia");
  const mMidia = await ministerio("Midia");
  const mOutro = await ministerio("Outro");
  await knex("ministerio_lider").insert({ id_ministerio: mMidia, id_usuario: lider });
  await knex("usuario_ministerio").insert([
    { id_ministerio: mMidia, id_usuario: ana },
    { id_ministerio: mMidia, id_usuario: bia },
  ]);
  const uAdmin = { id_usuario: admin, tipo: ADMIN };
  const uLider = { id_usuario: lider, tipo: USER_TYPES.LEADER };
  const uMembro = { id_usuario: ana, tipo: USER_TYPES.MEMBER };

  // ---------- Permissões ----------
  const estrutura = {
    funcoes: [{ nome: "Story", vagas: 1 }, { nome: "Fotos", vagas: 2 }, { nome: "Cobertura" }],
    campos: [{ rotulo: "Link do drive", tipo: "texto" }, { rotulo: "Formato", tipo: "lista", opcoes: ["Vertical", "Horizontal"] }],
  };
  let salvo = await EstruturaMinisterioService.salvar(mMidia, estrutura, uLider);
  ok(salvo.funcoes.map((f) => f.nome).join(",") === "Story,Fotos,Cobertura", "líder configura as funções do próprio ministério");
  ok(salvo.funcoes[2].vagas === null, "função sem vagas = sem limite");
  let e = await erroDe(() => EstruturaMinisterioService.salvar(mOutro, estrutura, uLider));
  ok(e?.statusCode === 403, "líder NÃO altera ministério que não lidera");
  e = await erroDe(() => EstruturaMinisterioService.salvar(mMidia, estrutura, uMembro));
  ok(e?.statusCode === 403, "membro não altera ministério");
  e = await erroDe(() => EstruturaMinisterioService.salvar(mOutro, { funcoes: [{ nome: "Som" }], campos: [] }, uAdmin));
  ok(e === null, "admin altera qualquer ministério");
  const gestaoLider = await MinisterioService.listarParaGestao(uLider);
  ok(gestaoLider.length === 1 && gestaoLider[0].id_ministerio === mMidia, "tela Ministérios: líder vê só o que lidera");
  ok(gestaoLider[0].equipe.length === 2 && gestaoLider[0].funcoes.length === 3, "…com a equipe e as funções");

  // ---------- Validações ----------
  e = await erroDe(() => EstruturaMinisterioService.salvar(mMidia, { funcoes: [{ nome: "Fotos" }, { nome: "fotos" }], campos: [] }, uLider));
  ok(e?.statusCode === 400, "não aceita duas funções com o mesmo nome");
  e = await erroDe(() => EstruturaMinisterioService.salvar(mMidia, { funcoes: [], campos: [{ rotulo: "Tipo", tipo: "lista", opcoes: ["Só uma"] }] }, uLider));
  ok(e?.statusCode === 400, "lista precisa de pelo menos 2 opções");
  e = await erroDe(() => EstruturaMinisterioService.salvar(mMidia, { funcoes: [{ nome: "X", vagas: 0 }], campos: [] }, uLider));
  ok(e?.statusCode === 400, "vagas precisam ser de 1 a 99");

  // ---------- Escala usa as funções configuradas ----------
  const ev = await EscalaService.createEvento(
    { titulo: `Culto ${sufixo}`, data_hora: "2032-05-02 19:00:00", data_hora_fim: "2032-05-02 21:00:00", id_ministerios: [mMidia], status: "rascunho" },
    admin,
    ADMIN
  );
  criados.eventos.push(ev.id_escala_evento);
  const area = await knex("escala_area").where({ id_escala_evento: ev.id_escala_evento }).first();
  const story = salvo.funcoes[0];
  await EscalaService.addAtribuicao(area.id_escala_area, ana, admin, ADMIN, { funcao: story.chave, [salvo.campos[1].chave]: "Vertical" });
  e = await erroDe(() => EscalaService.addAtribuicao(area.id_escala_area, bia, admin, ADMIN, { funcao: story.chave }));
  ok(e?.statusCode === 409 && /Story/.test(e.message), "Story tem 1 vaga: a 2ª pessoa é barrada (mensagem com o nome da função)");
  e = await erroDe(() => EscalaService.addAtribuicao(area.id_escala_area, bia, admin, ADMIN, { funcao: "inexistente" }, { confirmarConflitos: true }));
  ok(e?.statusCode === 409 && e.confirmavel === false, "função que o ministério não tem é bloqueada");
  e = await erroDe(() => EscalaService.addAtribuicao(area.id_escala_area, bia, admin, ADMIN, { funcao: salvo.funcoes[1].chave, [salvo.campos[1].chave]: "Diagonal" }, { confirmarConflitos: true }));
  ok(e?.statusCode === 409 && /Formato/.test(e.message), "opção fora da lista do campo é bloqueada");

  let completo = await EscalaService.getEventoCompleto(ev.id_escala_evento, admin, ADMIN);
  ok(completo.areas[0].funcoes.length === 3 && completo.areas[0].campos.length === 2, "evento traz funções e campos do ministério");

  // ---------- Ajuste só deste evento ----------
  const fotos = salvo.funcoes[1];
  const cobertura = salvo.funcoes[2];
  e = await erroDe(() => EstruturaMinisterioService.ajustarArea(area.id_escala_area, [{ id_ministerio_funcao: story.id_ministerio_funcao, oculta: true }], uLider));
  ok(e?.statusCode === 400, "não esconde função que já tem gente escalada");
  const ajustado = await EstruturaMinisterioService.ajustarArea(
    area.id_escala_area,
    [{ id_ministerio_funcao: cobertura.id_ministerio_funcao, oculta: true }, { id_ministerio_funcao: fotos.id_ministerio_funcao, vagas: 5 }],
    uLider
  );
  ok(!ajustado.funcoes.some((f) => f.chave === cobertura.chave), "esconder Cobertura neste evento");
  ok(ajustado.funcoes.find((f) => f.chave === fotos.chave)?.vagas === 5, "Fotos com 5 vagas só neste evento");
  const padrao = await EstruturaMinisterioService.obter(mMidia);
  ok(padrao.funcoes.find((f) => f.chave === fotos.chave)?.vagas === 2, "o padrão do ministério continua 2");
  e = await erroDe(() => EstruturaMinisterioService.ajustarArea(area.id_escala_area, [], { id_usuario: lider, tipo: USER_TYPES.LEADER, outro: 1 }));
  ok(e === null, "líder do ministério ajusta o evento");
  await knex("ministerio_lider").where({ id_ministerio: mMidia, id_usuario: lider }).del();
  e = await erroDe(() => EstruturaMinisterioService.ajustarArea(area.id_escala_area, [], uLider));
  ok(e?.statusCode === 403, "quem não lidera o ministério não ajusta o evento");
  await knex("ministerio_lider").insert({ id_ministerio: mMidia, id_usuario: lider });

  // ---------- Renomear e tirar funções ----------
  salvo = await EstruturaMinisterioService.salvar(
    mMidia,
    {
      funcoes: [{ id_ministerio_funcao: story.id_ministerio_funcao, nome: "Stories", vagas: 1 }, { id_ministerio_funcao: cobertura.id_ministerio_funcao, nome: "Cobertura" }],
      campos: [],
    },
    uLider
  );
  ok(salvo.funcoes.find((f) => f.nome === "Stories")?.chave === story.chave, "renomear mantém a chave (escalas antigas continuam ligadas)");
  ok(!(await knex("ministerio_funcao").where("id_ministerio_funcao", fotos.id_ministerio_funcao).first()), "função nunca usada é apagada ao tirar");
  completo = await EscalaService.getEventoCompleto(ev.id_escala_evento, admin, ADMIN);
  const slots = Object.values(
    (await EscalaService._formatarEventosComPermissao([completo], [], ADMIN))[0].instrumentos
  );
  ok(slots.find((s) => s.tipo === story.chave)?.nome === "Stories", "planilha mostra o nome novo");

  salvo = await EstruturaMinisterioService.salvar(mMidia, { funcoes: [{ id_ministerio_funcao: cobertura.id_ministerio_funcao, nome: "Cobertura" }], campos: [] }, uLider);
  const arquivada = await knex("ministerio_funcao").where("id_ministerio_funcao", story.id_ministerio_funcao).first();
  ok(arquivada && !arquivada.ativo, "função já usada numa escala é arquivada (não apagada)");
  completo = await EscalaService.getEventoCompleto(ev.id_escala_evento, admin, ADMIN);
  const slots2 = Object.values((await EscalaService._formatarEventosComPermissao([completo], [], ADMIN))[0].instrumentos);
  ok(slots2.find((s) => s.tipo === story.chave)?.membros.length === 1, "quem estava na função arquivada continua aparecendo");
  const atrib = await knex("escala_atribuicao").where({ id_escala_area: area.id_escala_area, id_usuario: ana }).first();
  e = await erroDe(() => EscalaService.updateAtribuicao(atrib.id_escala_atribuicao, { funcao: story.chave, observacoes: "ok" }, admin, ADMIN));
  ok(e === null, "dá para editar a observação de quem está numa função arquivada");

  salvo = await EstruturaMinisterioService.salvar(mMidia, { funcoes: [{ nome: "Cobertura" }, { nome: "Stories" }], campos: [] }, uLider);
  ok(salvo.funcoes.find((f) => f.nome === "Stories")?.chave === story.chave, "recriar com o mesmo nome reativa a arquivada");

  // ---------- Líder: só descrição ----------
  await MinisterioService.update(mMidia, { descricao: "Equipe de mídia" });
  const m = await knex("ministerio").where("id_ministerio", mMidia).first();
  ok(m.descricao === "Equipe de mídia", "descrição atualizada");
}

try {
  await main();
} catch (e) {
  console.error("ERRO:", e);
  falhas += 1;
} finally {
  if (criados.eventos.length) await knex("escala_evento").whereIn("id_escala_evento", criados.eventos).del();
  if (criados.usuarios.length) {
    await knex("notificacao").whereIn("id_usuario", criados.usuarios).del();
    await knex("usuario").whereIn("id_usuario", criados.usuarios).del();
  }
  if (criados.ministerios.length) await knex("ministerio").whereIn("id_ministerio", criados.ministerios).del();
  await knex.destroy();
}

console.log(falhas === 0 ? "\nTodos os testes passaram." : `\n${falhas} falha(s).`);
process.exit(falhas === 0 ? 0 : 1);
