/**
 * Coloca o conteúdo das apostilas (PDF) nos módulos da Escola de Discípulos, uma aula por bloco
 * de "Texto longo" com formatação (títulos, versículos, listas, caixas de resumo e atividades).
 * Depois disso, tudo continua editável pelo sistema (Admin → Módulos → Editar).
 *
 * O que faz em cada módulo encontrado:
 *   - tira os blocos de texto (Texto curto / Texto longo) que existem hoje;
 *   - põe as aulas no lugar do primeiro texto que havia (ou no começo, se não havia texto);
 *   - mantém os outros blocos (vídeo, arquivo, link...) na mesma ordem.
 * Tudo numa transação: se algo falhar, nada muda. Rodar de novo substitui as aulas de novo.
 *
 * O arquivo das aulas não fica no Git (material da igreja; repositório público): fica em dados/.
 * Formato:
 *   { "modulos": [ { "procurar": "Discipulado 1", "aulas": [ { "label": "Aula 1 · A Casa", "conteudo": "..." } ] } ] }
 *   "procurar": "Discipulado N" acha o módulo com "Discipulado N" no nome; outro texto acha pelo nome contendo esse texto.
 *
 * Uso (sempre faça o backup antes):
 *   node scripts/importarAulas.js --backup > dados/backup-modulos.json        # guarda o conteúdo atual
 *   node scripts/importarAulas.js dados/aulas-discipulado.json                # simulação, não grava
 *   node scripts/importarAulas.js dados/aulas-discipulado.json --confirmar    # grava
 *   node scripts/importarAulas.js --restaurar dados/backup-modulos.json --confirmar   # volta o backup
 *
 * No servidor (o arquivo fica na máquina, o script lê pela entrada padrão com "-"):
 *   docker compose exec -T backend node scripts/importarAulas.js --backup > backup-modulos.json
 *   docker compose exec -T backend node scripts/importarAulas.js - < aulas-discipulado.json
 *   docker compose exec -T backend node scripts/importarAulas.js - --confirmar < aulas-discipulado.json
 *   docker compose exec -T backend node scripts/importarAulas.js --restaurar - --confirmar < backup-modulos.json
 */
import fs from "node:fs";
import knex from "../src/database/index.js";

const args = process.argv.slice(2);
const confirmar = args.includes("--confirmar");
const modoBackup = args.includes("--backup");
const modoRestaurar = args.includes("--restaurar");
const arquivo = args.find((a) => !a.startsWith("--"));

/** MySQL TEXT guarda até 65.535 bytes */
const LIMITE_BYTES = 65000;
const TIPOS_TEXTO = new Set(["texto", "textarea"]);

// Mensagens vão para a saída de erro; a saída padrão fica livre para o JSON do backup
const log = (...m) => console.error(...m);

function lerEntrada(caminho) {
  if (!caminho) throw new Error("Informe o arquivo JSON (ou - para ler da entrada padrão).");
  const texto = caminho === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(caminho, "utf8");
  return JSON.parse(texto.replace(/^﻿/, ""));
}

const semAcento = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function casa(titulo, procurar) {
  const t = semAcento(titulo);
  const n = semAcento(procurar).match(/^discipulado\s*0?(\d+)$/);
  if (n) return new RegExp(`\\bdiscipulado\\s*0?${n[1]}(?!\\d)`).test(t);
  return t.includes(semAcento(procurar).trim());
}

async function camposDo(trx, idModulo) {
  return trx("modulo_campo as mc")
    .join("campo_personalizado as cp", "cp.id_campo", "mc.id_campo")
    .where("mc.id_modulo", idModulo)
    .orderBy("mc.ordem", "asc")
    .select("mc.id", "mc.id_campo", "cp.tipo_campo", "mc.label", "mc.conteudo", "mc.ordem");
}

async function regravar(trx, idModulo, lista) {
  await trx("modulo_campo").where({ id_modulo: idModulo }).del();
  if (!lista.length) return;
  await trx("modulo_campo").insert(
    lista.map((c, i) => ({
      ...(c.id ? { id: c.id } : {}),
      id_modulo: idModulo,
      id_campo: c.id_campo,
      label: String(c.label || "").slice(0, 255),
      conteudo: String(c.conteudo ?? ""),
      ordem: i + 1,
    }))
  );
}

const kb = (s) => `${(Buffer.byteLength(String(s ?? ""), "utf8") / 1024).toFixed(1)} KB`;

async function backup() {
  const modulos = await knex("modulo").select("id_modulo", "titulo").orderBy("id_modulo");
  const saida = { criadoEm: new Date().toISOString(), modulos: [] };
  for (const m of modulos) {
    saida.modulos.push({ id_modulo: m.id_modulo, titulo: m.titulo, campos: await camposDo(knex, m.id_modulo) });
  }
  process.stdout.write(JSON.stringify(saida, null, 1));
  log(`Backup de ${modulos.length} módulos (${saida.modulos.reduce((s, m) => s + m.campos.length, 0)} blocos).`);
}

async function restaurar() {
  const dados = lerEntrada(arquivo);
  if (!Array.isArray(dados.modulos)) throw new Error("Arquivo de backup inválido (falta a lista de módulos).");
  await knex.transaction(async (trx) => {
    for (const m of dados.modulos) {
      const existe = await trx("modulo").where({ id_modulo: m.id_modulo }).first();
      if (!existe) {
        log(`- Módulo ${m.id_modulo} (${m.titulo}) não existe mais: pulado.`);
        continue;
      }
      const atuais = await camposDo(trx, m.id_modulo);
      const igual =
        atuais.length === m.campos.length &&
        atuais.every((c, i) => c.id_campo === m.campos[i].id_campo && c.label === m.campos[i].label && c.conteudo === m.campos[i].conteudo);
      if (igual) continue;
      log(`- ${existe.titulo}: ${atuais.length} blocos hoje → ${m.campos.length} do backup`);
      if (confirmar) await regravar(trx, m.id_modulo, m.campos);
    }
  });
  log(confirmar ? "Backup restaurado." : "\nSIMULAÇÃO: nada foi gravado. Rode de novo com --confirmar para restaurar.");
}

async function importar() {
  const dados = lerEntrada(arquivo);
  if (!Array.isArray(dados.modulos) || !dados.modulos.length) throw new Error("O arquivo não tem a lista \"modulos\".");

  const textarea = await knex("campo_personalizado").where({ tipo_campo: "textarea" }).first();
  if (!textarea) throw new Error("O tipo de campo \"textarea\" (Texto longo) não existe no banco.");
  const modalidades = String(textarea.modalidades || "");
  if (modalidades && !modalidades.includes("modulo")) {
    throw new Error("O tipo \"Texto longo\" não está liberado para módulos (campo_personalizado.modalidades).");
  }

  const modulos = await knex("modulo").select("id_modulo", "titulo");
  const problemas = [];
  const planos = [];

  for (const item of dados.modulos) {
    const achados = modulos.filter((m) => casa(m.titulo, item.procurar));
    if (achados.length !== 1) {
      problemas.push(
        achados.length
          ? `"${item.procurar}": ${achados.length} módulos com esse nome (${achados.map((m) => `#${m.id_modulo} ${m.titulo}`).join("; ")})`
          : `"${item.procurar}": nenhum módulo com esse nome`
      );
      continue;
    }
    const aulas = (item.aulas || []).filter((a) => String(a.conteudo || "").trim());
    const grandes = aulas.filter((a) => Buffer.byteLength(a.conteudo, "utf8") > LIMITE_BYTES);
    if (!aulas.length || grandes.length) {
      problemas.push(`"${item.procurar}": ${aulas.length ? `aula grande demais (${grandes.map((a) => a.label).join(", ")})` : "sem aulas"}`);
      continue;
    }
    planos.push({ modulo: achados[0], aulas });
  }

  log(confirmar ? "GRAVANDO\n" : "SIMULAÇÃO (nada é gravado)\n");
  await knex.transaction(async (trx) => {
    for (const { modulo, aulas } of planos) {
      const atuais = await camposDo(trx, modulo.id_modulo);
      const pos = atuais.findIndex((c) => TIPOS_TEXTO.has(c.tipo_campo));
      const textos = atuais.filter((c) => TIPOS_TEXTO.has(c.tipo_campo));
      const outros = atuais.filter((c) => !TIPOS_TEXTO.has(c.tipo_campo));
      const antesDasAulas = pos === -1 ? [] : atuais.slice(0, pos).filter((c) => !TIPOS_TEXTO.has(c.tipo_campo));
      const depois = outros.filter((c) => !antesDasAulas.includes(c));
      const novas = aulas.map((a) => ({ id_campo: textarea.id_campo, label: a.label, conteudo: a.conteudo.trim() }));
      const lista = [...antesDasAulas, ...novas, ...depois];

      log(`■ ${modulo.titulo} (#${modulo.id_modulo})`);
      for (const t of textos) log(`   sai   ${t.tipo_campo.padEnd(8)} "${t.label}" (${kb(t.conteudo)})`);
      for (const o of outros) log(`   fica  ${o.tipo_campo.padEnd(8)} "${o.label}"`);
      log(`   entra ${novas.length} aulas (${kb(novas.map((n) => n.conteudo).join(""))}): ${novas.map((n) => n.label.split(" · ")[0]).join(", ")}`);
      if (confirmar) await regravar(trx, modulo.id_modulo, lista);
    }
  });

  if (problemas.length) {
    log("\nNão aplicado (confira o nome do módulo no sistema):");
    for (const p of problemas) log(`  - ${p}`);
  }
  log(
    confirmar
      ? `\nPronto: ${planos.length} módulo(s) atualizados.`
      : `\n${planos.length} módulo(s) seriam atualizados. Faça o backup e rode de novo com --confirmar para gravar.`
  );
}

try {
  if (modoBackup) await backup();
  else if (modoRestaurar) await restaurar();
  else await importar();
} catch (e) {
  log(`Erro: ${e.message}`);
  process.exitCode = 1;
} finally {
  await knex.destroy();
}
