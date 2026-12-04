/**
 * Teste das fotos do site (banco de DESENVOLVIMENTO): segurança do envio, histórico e restauração.
 * Usa um lugar sem foto trocada, cria imagens de teste e apaga tudo no final.
 * Uso: node scripts/testFotosSite.js
 */
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import knex from "../src/database/index.js";
import FotoSiteService, { processarImagem, PASTA_FOTOS } from "../src/services/FotoSiteService.js";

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

const CHAVE = "casa-programacao";
const req = { usuario: { id_usuario: null }, ip: "127.0.0.1", headers: { "user-agent": "teste" }, socket: {} };
const foto = (w, h, cor = "#3a6ea5") =>
  sharp({ create: { width: w, height: h, channels: 3, background: cor } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: "teste", Artist: "camera" } } })
    .toBuffer();

const antes = await knex("site_foto").where({ chave: CHAVE }).first();
const histAntes = await knex("site_foto_historico").where({ chave: CHAVE }).count({ n: "*" }).first();
if (antes || Number(histAntes.n)) {
  console.error(`O lugar ${CHAVE} já tem foto trocada no banco local; o teste não mexe nele.`);
  process.exit(1);
}

try {
  // segurança do arquivo
  const falso = Buffer.from("<html><script>alert(1)</script></html>");
  ok((await erroDe(() => processarImagem(falso)))?.statusCode === 400, "arquivo que não é imagem (HTML renomeado) é recusado");
  ok(/pequena demais/.test((await erroDe(async () => processarImagem(await foto(400, 300))))?.message || ""), "foto pequena demais é recusada");
  const grande = await processarImagem(await foto(4000, 3000));
  ok(grande.largura === 2400 && grande.altura === 1800, "foto grande é reduzida para 2400 px no lado maior");
  const meta = await sharp(grande.buffer).metadata();
  ok(meta.format === "jpeg" && !meta.exif, "a foto é regravada como JPEG e sem metadados (EXIF)");

  // lugar inexistente
  ok((await erroDe(() => FotoSiteService.trocar("../../etc", { buffer: Buffer.from("x") }, {}, req)))?.statusCode === 404, "lugar que não existe é recusado");

  // troca, histórico e restauração
  let lista = await FotoSiteService.trocar(CHAVE, { buffer: await foto(1600, 1000, "#aa0000") }, { foco_x: 30, foco_y: 120, descricao: "Culto\u0007 de domingo" }, req);
  let lugar = lista.find((l) => l.chave === CHAVE);
  ok(lugar.personalizada && /^\/uploads\/site\/casa-programacao-[a-f0-9]{24}\.jpg$/.test(lugar.url), "foto salva com nome aleatório na pasta do site");
  ok(lugar.foco_x === 30 && lugar.foco_y === 100, "ponto de interesse fica entre 0 e 100");
  ok(lugar.descricao === "Culto de domingo", "descrição vira texto simples (sem caracteres de controle)");
  const primeira = lugar.url;

  lista = await FotoSiteService.trocar(CHAVE, { buffer: await foto(1600, 1000, "#00aa00") }, {}, req);
  lugar = lista.find((l) => l.chave === CHAVE);
  ok(lugar.anteriores.length === 1 && lugar.anteriores[0].url === primeira, "a foto anterior vai para o histórico");

  lista = await FotoSiteService.usarAnterior(CHAVE, lugar.anteriores[0].id, req);
  lugar = lista.find((l) => l.chave === CHAVE);
  ok(lugar.url === primeira && lugar.anteriores.length === 1, "dá para voltar a uma foto anterior (e a atual fica guardada)");

  lista = await FotoSiteService.ajustar(CHAVE, { foco_x: 70 }, req);
  ok(lista.find((l) => l.chave === CHAVE).foco_x === 70, "ajustar só o enquadramento funciona");

  const publico = await FotoSiteService.emUso();
  ok(publico[CHAVE]?.url === primeira && !("atualizado_por" in publico[CHAVE]), "a lista pública mostra a foto sem dizer quem trocou");

  for (let i = 0; i < 8; i++) await FotoSiteService.trocar(CHAVE, { buffer: await foto(1200, 900, `#0000${(16 + i * 20).toString(16).padStart(2, "0")}`) }, {}, req);
  lugar = (await FotoSiteService.paraAdmin()).find((l) => l.chave === CHAVE);
  const arquivos = (await fs.readdir(PASTA_FOTOS)).filter((f) => f.startsWith(`${CHAVE}-`));
  ok(lugar.anteriores.length === 6 && arquivos.length === 7, "guarda as 6 fotos anteriores mais recentes e apaga os arquivos mais antigos");

  lista = await FotoSiteService.voltarOriginal(CHAVE, req);
  ok(!lista.find((l) => l.chave === CHAVE).personalizada, "voltar à foto original funciona");

  const log = await knex("log_seguranca").whereIn("evento", ["foto_site_alterada", "foto_site_restaurada"]).orderBy("criado_em", "desc").first();
  ok(log && /A Casa · Programação/.test(log.detalhes || ""), "cada troca fica no registro de segurança com o nome do lugar");
} catch (e) {
  ok(false, `erro inesperado: ${e?.message || e}`);
} finally {
  const sobras = await knex("site_foto_historico").where({ chave: CHAVE }).pluck("arquivo");
  const atual = await knex("site_foto").where({ chave: CHAVE }).pluck("arquivo");
  await knex("site_foto_historico").where({ chave: CHAVE }).del();
  await knex("site_foto").where({ chave: CHAVE }).del();
  await knex("log_seguranca").whereIn("evento", ["foto_site_alterada", "foto_site_restaurada"]).where("user_agent", "teste").del();
  for (const a of [...sobras, ...atual]) await fs.unlink(path.join(PASTA_FOTOS, a)).catch(() => {});
  console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
  await knex.destroy();
  process.exit(falhas ? 1 : 0);
}
