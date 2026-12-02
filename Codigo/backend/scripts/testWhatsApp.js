/**
 * Teste do envio pelo WhatsApp com uma Evolution API falsa (nada sai para o WhatsApp de verdade).
 *  - só envia com o celular conectado e pausa quando ele desconecta;
 *  - o código de confirmação fura a fila dos avisos;
 *  - número sem WhatsApp vira uma mensagem clara;
 *  - uma pessoa em várias funções recebe uma mensagem só.
 * Uso: node scripts/testWhatsApp.js
 */
import http from "node:http";

let estado = "open";
const recebidas = [];
const servidor = http.createServer((req, res) => {
  let corpo = "";
  req.on("data", (c) => (corpo += c));
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    if (req.headers.apikey !== "chave-teste") {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: "Unauthorized" }));
    }
    if (req.url.startsWith("/instance/connectionState/")) return res.end(JSON.stringify({ instance: { state: estado } }));
    if (req.url.startsWith("/message/sendText/")) {
      const { number, text } = JSON.parse(corpo || "{}");
      if (number.endsWith("00000000")) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ status: 400, response: { message: [{ exists: false, number }] } }));
      }
      recebidas.push({ number, text, em: Date.now() });
      return res.end(JSON.stringify({ key: { id: "x" } }));
    }
    res.statusCode = 404;
    res.end("{}");
  });
});
await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));

process.env.WHATSAPP_ENABLED = "true";
process.env.EVOLUTION_API_URL = `http://127.0.0.1:${servidor.address().port}`;
process.env.EVOLUTION_API_KEY = "chave-teste";
process.env.WHATSAPP_INTERVALO_MS = "300";

const { default: WhatsApp } = await import("../src/services/WhatsAppService.js");
const { agruparPorPessoa, resumoDasFuncoes } = await import("../src/services/EscalaService.js");

let falhas = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "OK  " : "FAIL"} ${msg}`);
  if (!cond) falhas += 1;
};

try {
  ok(!WhatsApp.estaConectado(), "antes de conferir, não considera o celular conectado");
  await WhatsApp.checarConexao();
  ok(WhatsApp.estaConectado(), "estado \"open\" na Evolution = conectado");

  // fila x prioridade
  const t0 = Date.now();
  const avisos = [1, 2, 3].map((i) => WhatsApp.enviarMensagem(`3199999000${i}`, `aviso ${i}`));
  const codigo = await WhatsApp.enviarMensagem("31988887777", "codigo", { prioridade: true });
  ok(codigo.ok && Date.now() - t0 < 250, "o código de confirmação sai na hora, sem esperar a fila dos avisos");
  await Promise.all(avisos);
  const ordemAvisos = recebidas.filter((r) => r.text.startsWith("aviso"));
  ok(ordemAvisos.length === 3 && ordemAvisos[2].em - ordemAvisos[0].em >= 500, "os avisos saem em fila, com intervalo entre eles");
  ok(recebidas.some((r) => r.number === "5531988887777"), "número com DDD vira o formato internacional (55...)");

  // número sem WhatsApp
  const sem = await WhatsApp.enviarMensagem("31900000000", "codigo", { prioridade: true });
  ok(!sem.ok && sem.semWhatsApp, "número sem WhatsApp é identificado");

  // desconectado
  estado = "close";
  await WhatsApp.checarConexao();
  ok(!WhatsApp.estaConectado(), "celular desconectado é percebido");
  const antes = recebidas.length;
  const r = await WhatsApp.enviarMensagem("31988887777", "x", { prioridade: true });
  ok(!r.ok && recebidas.length === antes, "desconectado: não tenta enviar (e a confirmação por WhatsApp deixa de ser exigida)");
  const { canaisDisponiveis } = await import("../src/services/VerificacaoService.js");
  const devConsole = process.env.VERIFICACAO_DEV_CONSOLE;
  process.env.VERIFICACAO_DEV_CONSOLE = "false";
  ok(canaisDisponiveis().whatsapp === false, "com o celular desconectado ninguém fica preso na confirmação do WhatsApp");
  process.env.VERIFICACAO_DEV_CONSOLE = devConsole;
  estado = "open";
  await WhatsApp.checarConexao();

  // agrupamento das funções
  const grupos = agruparPorPessoa([
    { id_usuario: 1, area_nome: "Louvor", detalhes: { funcao: "vocal" } },
    { id_usuario: 2, area_nome: "Mídia", detalhes: null },
    { id_usuario: 1, area_nome: "Recepção", detalhes: null },
  ]);
  ok(grupos.size === 2 && grupos.get(1).length === 2, "atribuições agrupadas por pessoa");
  ok(resumoDasFuncoes(grupos.get(1)).area === "Louvor e Recepção", "duas funções viram uma mensagem: \"Louvor e Recepção\"");
  ok(resumoDasFuncoes(grupos.get(2)).area === "Mídia", "uma função continua igual");

  // mensagem da escala com link e rodapé
  recebidas.length = 0;
  await WhatsApp.notificarEscalacao({ nome: "Ana Souza", telefone: "31988887777" }, { titulo: "Culto", data_hora: "2026-12-06T19:00:00" }, "Louvor");
  const texto = recebidas[0]?.text || "";
  ok(/casadosdiscipulos\.com\.br\/usuario\/escala/.test(texto), "aviso da escala traz o link da escala");
  ok(/Não é preciso responder/.test(texto), "aviso avisa que é mensagem automática");
} finally {
  servidor.close();
  console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
  process.exit(falhas ? 1 : 0);
}
