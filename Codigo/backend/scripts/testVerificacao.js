/**
 * Teste de integração da verificação de e-mail e WhatsApp (banco de DESENVOLVIMENTO).
 * Cria uma conta de teste, confere as regras de segurança e apaga tudo no final.
 * Uso: VERIFICACAO_DEV_CONSOLE=true node scripts/testVerificacao.js
 */
process.env.VERIFICACAO_DEV_CONSOLE = "true"; // códigos no log (capturados abaixo), sem enviar nada

const knex = (await import("../src/database/index.js")).default;
const { default: VerificacaoService, contatosPendentes, hashDoCodigo } = await import("../src/services/VerificacaoService.js");
const { default: UsuarioService } = await import("../src/services/UsuarioService.js");

if (process.env.NODE_ENV === "production") {
  console.error("Não rode este teste em produção.");
  process.exit(1);
}

let falhas = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "OK  " : "FAIL"} ${msg}`);
  if (!cond) falhas += 1;
};

// Captura o código que o modo de desenvolvimento escreve no log
let ultimoCodigo = null;
const logOriginal = console.log;
console.log = (...a) => {
  const m = String(a.join(" ")).match(/desenvolvimento\] Código para .*: (\d{6})$/);
  if (m) ultimoCodigo = m[1];
  else logOriginal(...a);
};

const req = { ip: "127.0.0.1", headers: { "user-agent": "teste" }, socket: {} };
const espera = async (fn) => {
  try {
    await fn();
    return null;
  } catch (e) {
    return e;
  }
};

const email = `teste.verificacao.${Date.now()}@exemplo.com`;
const [id] = await knex("usuario").insert({
  nome: "Teste Verificação",
  email,
  senha: "$2b$12$abcdefghijklmnopqrstuuJ1c0cJpGJ9yVnNnqU0f6xV3t5mVfZ4m",
  tipo: "membro",
  ativo: true,
  telefone: "31988887777",
});

try {
  let u = await knex("usuario").where({ id_usuario: id }).first();
  ok(contatosPendentes(u).join(",") === "email,whatsapp", "conta nova começa com e-mail e WhatsApp pendentes");

  // envio e armazenamento
  await VerificacaoService.enviar(id, "email", req);
  const linha = await knex("verificacao_contato").where({ id_usuario: id, canal: "email" }).orderBy("id", "desc").first();
  ok(/^\d{6}$/.test(ultimoCodigo), "código de 6 dígitos gerado");
  ok(linha && !JSON.stringify(linha).includes(ultimoCodigo), "o código não é guardado no banco (só o hash)");
  ok(linha.codigo_hash === hashDoCodigo(id, "email", email, ultimoCodigo), "hash amarrado à pessoa, ao canal e ao destino");
  ok(linha.codigo_hash !== hashDoCodigo(id, "email", "outro@exemplo.com", ultimoCodigo), "o mesmo código não vale para outro destino");

  // reenvio rápido bloqueado
  const e1 = await espera(() => VerificacaoService.enviar(id, "email", req));
  ok(e1?.statusCode === 429 && e1?.codigo === "AGUARDE", "pedir outro código antes de 60 s é bloqueado");

  // tentativas
  const codigoCerto = ultimoCodigo;
  const errado = codigoCerto === "000000" ? "111111" : "000000";
  const e2 = await espera(() => VerificacaoService.confirmar(id, "email", errado, req));
  ok(e2?.codigo === "CODIGO_INCORRETO" && /Restam 4/.test(e2.message), "código errado avisa as tentativas restantes");
  for (let i = 0; i < 3; i++) await espera(() => VerificacaoService.confirmar(id, "email", errado, req));
  const e3 = await espera(() => VerificacaoService.confirmar(id, "email", errado, req));
  ok(e3?.codigo === "CODIGO_EXPIRADO", "na 5ª tentativa errada o código deixa de valer");
  const e4 = await espera(() => VerificacaoService.confirmar(id, "email", codigoCerto, req));
  ok(e4?.codigo === "CODIGO_EXPIRADO", "depois de 5 erros, nem o código certo vale mais");

  // novo código (libera o intervalo para o teste) e confirmação
  await knex("verificacao_contato").where({ id_usuario: id }).update({ criado_em: knex.raw("NOW() - INTERVAL 2 MINUTE") });
  await VerificacaoService.enviar(id, "email", req);
  const anterior = ultimoCodigo;
  const st = await VerificacaoService.confirmar(id, "email", anterior, req);
  ok(st.email.verificado && st.pendentes.join(",") === "whatsapp", "código certo confirma o e-mail");
  const e5 = await espera(() => VerificacaoService.confirmar(id, "email", anterior, req));
  ok(e5 !== null, "o mesmo código não pode ser usado duas vezes");

  // expiração
  await knex("verificacao_contato").where({ id_usuario: id }).update({ criado_em: knex.raw("NOW() - INTERVAL 2 MINUTE") });
  await VerificacaoService.enviar(id, "whatsapp", req);
  const codWhats = ultimoCodigo;
  await knex("verificacao_contato").where({ id_usuario: id, canal: "whatsapp" }).update({ expira_em: knex.raw("NOW() - INTERVAL 1 SECOND") });
  const e6 = await espera(() => VerificacaoService.confirmar(id, "whatsapp", codWhats, req));
  ok(e6?.codigo === "CODIGO_EXPIRADO", "código vencido (mais de 10 min) não vale");

  // limite por hora
  await knex("verificacao_contato").where({ id_usuario: id, canal: "whatsapp" }).del();
  for (let i = 0; i < 5; i++) {
    await knex("verificacao_contato").insert({
      id_usuario: id, canal: "whatsapp", destino: "x", codigo_hash: "0".repeat(64),
      expira_em: knex.raw("NOW()"), criado_em: knex.raw(`NOW() - INTERVAL ${10 + i * 5} MINUTE`),
    });
  }
  const e7 = await espera(() => VerificacaoService.enviar(id, "whatsapp", req));
  ok(e7?.statusCode === 429 && /minutos/.test(e7.message), "mais de 5 códigos na mesma hora é bloqueado");
  await knex("verificacao_contato").where({ id_usuario: id, canal: "whatsapp" }).del();

  // dispensa e mudança de contato
  await VerificacaoService.dispensarWhatsApp(id, req);
  u = await knex("usuario").where({ id_usuario: id }).first();
  ok(contatosPendentes(u).length === 0, "\"Não uso WhatsApp\" libera com o e-mail confirmado");

  await UsuarioService.update(id, { telefone: "31977776666" });
  u = await knex("usuario").where({ id_usuario: id }).first();
  ok(!u.whatsapp_dispensado_em && contatosPendentes(u).includes("whatsapp"), "cadastrar um número desfaz a dispensa e pede verificação");

  await UsuarioService.update(id, { email: `novo.${email}` });
  u = await knex("usuario").where({ id_usuario: id }).first();
  ok(!u.email_verificado_em && contatosPendentes(u).includes("email"), "trocar o e-mail (pela secretaria ou perfil) exige confirmar de novo");

  const e8 = await espera(() => VerificacaoService.trocarEmail(id, "mais.um@exemplo.com", "senha-errada", req));
  ok(e8 && /Senha incorreta/.test(e8.message), "corrigir o e-mail na tela de verificação exige a senha");

  const log = await knex("log_seguranca").where({ id_usuario: id }).pluck("evento");
  ok(log.includes("verificacao_codigo_enviado") && log.includes("contato_verificado") && log.includes("whatsapp_dispensado"), "tudo fica no registro de segurança");
  const detalhes = await knex("log_seguranca").where({ id_usuario: id }).pluck("detalhes");
  ok(!detalhes.some((d) => d && /\b\d{6}\b/.test(String(d))), "o registro de segurança não guarda códigos");
} finally {
  await knex("log_seguranca").where({ id_usuario: id }).del().catch(() => {});
  await knex("usuario").where({ id_usuario: id }).del();
  console.log = logOriginal;
  console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
  await knex.destroy();
  process.exit(falhas ? 1 : 0);
}
