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
import CelulaFotoService, { PASTA_CELULAS } from "../src/services/CelulaFotoService.js";
import CelulaService from "../src/services/CelulaService.js";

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

let idCelulaTemp = null;
const COMPARTILHADA = "teste-compartilhada.jpg";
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

  // ---- Foto de cada célula (página Células) ----
  // Foto "inicial" de mentira, como as do seed (que podem ser usadas por mais de uma célula)
  await fs.mkdir(PASTA_CELULAS, { recursive: true });
  await fs.writeFile(path.join(PASTA_CELULAS, COMPARTILHADA), await foto(900, 600));
  const [idTemp] = await knex("celula").insert({ nome: "Teste foto (apagar)", ativa: false, imagem_url: `/uploads/celulas/${COMPARTILHADA}` });
  idCelulaTemp = idTemp;
  const falsa = await erroDe(() => CelulaFotoService.trocar(idTemp, { buffer: Buffer.from("<html>oi</html>") }, req));
  ok(falsa?.statusCode === 400 || /não é uma foto/i.test(falsa?.message || ""), "célula: arquivo que não é imagem é recusado");
  const fotoOk = await foto(1200, 800);
  const inexistente = await erroDe(() => CelulaFotoService.trocar(999999999, { buffer: fotoOk }, req));
  ok(/não encontrada/i.test(inexistente?.message || ""), "célula: célula que não existe dá erro claro");
  const r1 = await CelulaFotoService.trocar(idTemp, { buffer: await foto(1600, 1000) }, req);
  ok(/^\/uploads\/celulas\/celula-\d+-[a-f0-9]{24}\.jpg$/.test(r1.imagem_url), "célula: foto salva com nome aleatório");
  const arq1 = path.join(PASTA_CELULAS, path.basename(r1.imagem_url));
  ok(await fs.stat(arq1).then(() => true, () => false), "célula: arquivo gravado");
  ok(await fs.stat(path.join(PASTA_CELULAS, COMPARTILHADA)).then(() => true, () => false), "célula: a foto inicial compartilhada não é apagada ao trocar");
  const r2 = await CelulaFotoService.trocar(idTemp, { buffer: await foto(1600, 1000, "#00326c") }, req);
  ok(!(await fs.stat(arq1).then(() => true, () => false)), "célula: ao trocar de novo, a foto anterior enviada é apagada");
  await CelulaFotoService.remover(idTemp, req);
  const semFoto = await knex("celula").where({ id_celula: idTemp }).first("imagem_url");
  ok(semFoto.imagem_url === null && !(await fs.stat(path.join(PASTA_CELULAS, path.basename(r2.imagem_url))).then(() => true, () => false)), "célula: usar a foto padrão limpa o campo e apaga o arquivo");
  const r3 = await CelulaFotoService.trocar(idTemp, { buffer: await foto(1200, 800) }, req);
  await CelulaService.delete(idTemp);
  idCelulaTemp = null;
  ok(!(await fs.stat(path.join(PASTA_CELULAS, path.basename(r3.imagem_url))).then(() => true, () => false)), "célula: excluir a célula apaga a foto dela");
} catch (e) {
  ok(false, `erro inesperado: ${e?.message || e}`);
} finally {
  await fs.unlink(path.join(PASTA_CELULAS, COMPARTILHADA)).catch(() => {});
  if (idCelulaTemp) {
    const c = await knex("celula").where({ id_celula: idCelulaTemp }).first("imagem_url");
    await CelulaFotoService.apagarArquivoDa(c?.imagem_url);
    await knex("celula").where({ id_celula: idCelulaTemp }).del();
  }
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
