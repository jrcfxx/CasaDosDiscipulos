/**
 * Serviço de integração com WhatsApp via Evolution API
 * Envia notificações por mensagem de texto
 *
 * Requer Evolution API rodando (Docker ou self-hosted)
 * Documentação: https://doc.evolution-api.com
 */

import { SLOT_META, rotuloDeChave } from "../utils/escalaUnificada.js";

const EVOLUTION_API_URL = process.env.EVOLUTION_API_URL || "";
const EVOLUTION_INSTANCE = process.env.EVOLUTION_INSTANCE_NAME || "casadosdiscipulos";
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || "";
const WHATSAPP_ENABLED = String(process.env.WHATSAPP_ENABLED || "").toLowerCase() === "true";

/**
 * Normaliza número para formato E.164 (ex: 5511999999999)
 * Aceita: (11) 99999-9999, 11 999999999, +55 11 99999-9999, etc.
 * @param {string} telefone
 * @returns {string|null} Número em E.164 ou null se inválido
 */
function normalizarTelefone(telefone) {
  if (!telefone || typeof telefone !== "string") return null;
  const digits = telefone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) return null;
  // Brasil: se começar com 55, ok; senão adicionar 55
  const brasileiro = digits.length === 10 || digits.length === 11;
  const e164 = brasileiro ? `55${digits}` : digits.startsWith("55") ? digits : `55${digits}`;
  return e164;
}

/**
 * Verifica se o WhatsApp está configurado
 * Exige URL, API key e flag explícita WHATSAPP_ENABLED=true
 */
function estaConfigurado() {
  return Boolean(WHATSAPP_ENABLED && EVOLUTION_API_URL && EVOLUTION_API_KEY);
}

// ------------------------------------------------------------------ conexão do celular
/**
 * Estado real da instância na Evolution ("open" = celular conectado), conferido a cada minuto.
 * Configurado não basta: se o celular desconectar (QR expirado, troca de chip), o sistema para de
 * exigir a confirmação por WhatsApp e não tenta enviar — ninguém fica preso esperando um código.
 */
const INTERVALO_STATUS_MS = 60_000;
let conectado = false;
let ultimaChecagem = null;
let ultimoEstado = "desconhecido";
let monitor = null;

async function checarConexao() {
  if (!estaConfigurado()) {
    conectado = false;
    ultimoEstado = "nao_configurado";
    return conectado;
  }
  let estado = "erro";
  try {
    const url = `${EVOLUTION_API_URL.replace(/\/$/, "")}/instance/connectionState/${EVOLUTION_INSTANCE}`;
    const res = await fetch(url, { headers: { apikey: EVOLUTION_API_KEY }, signal: AbortSignal.timeout(8000) });
    const data = await res.json().catch(() => ({}));
    estado = String(data?.instance?.state || data?.state || (res.ok ? "desconhecido" : `http_${res.status}`));
  } catch (err) {
    estado = err?.name === "TimeoutError" ? "sem_resposta" : "inacessivel";
  }
  const agora = estado === "open";
  if (agora !== conectado || estado !== ultimoEstado) {
    console.log(agora ? "[WhatsApp] Celular conectado: envios ligados." : `[WhatsApp] Sem conexão (${estado}): envios e confirmação por WhatsApp pausados.`);
  }
  conectado = agora;
  ultimoEstado = estado;
  ultimaChecagem = new Date();
  return conectado;
}

/** Começa a acompanhar a conexão (chamado ao subir a API) */
function iniciarMonitor() {
  if (monitor || !estaConfigurado()) return;
  checarConexao();
  monitor = setInterval(checarConexao, INTERVALO_STATUS_MS);
  monitor.unref?.();
}

/** Configurado E com o celular conectado agora */
function estaConectado() {
  return estaConfigurado() && conectado;
}

function situacao() {
  return { configurado: estaConfigurado(), conectado: estaConectado(), estado: ultimoEstado, checado_em: ultimaChecagem };
}

/** Mostra só o começo e o fim do número nos logs (dado pessoal) */
function mascararTelefone(e164) {
  const s = String(e164 || "");
  return s.length > 6 ? `${s.slice(0, 4)}*****${s.slice(-2)}` : "***";
}

const TIMEOUT_MS = Number(process.env.WHATSAPP_TIMEOUT_MS) || 15000;
// Intervalo entre mensagens: disparos em rajada podem bloquear o número no WhatsApp
const INTERVALO_MS = Number(process.env.WHATSAPP_INTERVALO_MS ?? 3000);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let fila = Promise.resolve();

/** Envio imediato (uso interno da fila) */
async function enviarAgora(numeroE164, mensagem) {
  const url = `${EVOLUTION_API_URL.replace(/\/$/, "")}/message/sendText/${EVOLUTION_INSTANCE}`;
  const headers = {
    "Content-Type": "application/json",
    ...(EVOLUTION_API_KEY && { apikey: EVOLUTION_API_KEY }),
  };
  const body = {
    number: numeroE164,
    text: String(mensagem).slice(0, 4096),
  };
  const destino = mascararTelefone(numeroE164);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      // Se a Evolution travar, não prende a fila nem a requisição de quem chamou
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      console.log("[WhatsApp] Mensagem enviada para", destino);
      return { ok: true };
    }

    // Número que não tem WhatsApp: a Evolution responde 400 com "exists": false
    const semWhatsApp = /"exists"\s*:\s*false/.test(JSON.stringify(data));
    if (semWhatsApp) {
      console.error("[WhatsApp] Número sem WhatsApp:", destino);
      return { ok: false, semWhatsApp: true, error: "Número sem WhatsApp" };
    }
    // Instância caiu no meio do caminho: atualiza o estado já
    if (res.status === 404 || /not connected|connection closed|closed/i.test(JSON.stringify(data))) checarConexao();
    const errMsg = typeof data?.message === "string" ? data.message : data?.error || res.statusText || `HTTP ${res.status}`;
    console.error("[WhatsApp] Erro ao enviar para", destino, "-", errMsg);
    return { ok: false, error: String(errMsg) };
  } catch (err) {
    const msg = err?.name === "TimeoutError" ? `sem resposta em ${TIMEOUT_MS} ms` : err?.message;
    console.error("[WhatsApp] Falha ao conectar (", destino, "):", msg);
    return { ok: false, error: msg || "Erro ao conectar com Evolution API" };
  }
}

/**
 * Envia mensagem de texto via Evolution API.
 * Todas as mensagens passam por uma fila única, uma de cada vez, com intervalo
 * entre elas. Quem chama não precisa (e não deve) aguardar em fluxos de tela.
 * @param {string} numero - Número do destinatário (E.164 ou formato BR)
 * @param {string} mensagem - Texto a enviar
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
function enviarMensagem(numero, mensagem, { prioridade = false } = {}) {
  if (!estaConfigurado()) {
    return Promise.resolve({ ok: false, error: "WhatsApp não configurado (EVOLUTION_API_URL)" });
  }
  if (!conectado) {
    return Promise.resolve({ ok: false, error: "WhatsApp da Casa desconectado" });
  }
  const numeroE164 = normalizarTelefone(numero);
  if (!numeroE164) {
    return Promise.resolve({ ok: false, error: "Número de telefone inválido" });
  }
  // Código de confirmação: a pessoa está esperando na tela, então não entra atrás dos avisos
  if (prioridade) return enviarAgora(numeroE164, mensagem);
  const tarefa = fila.then(() => enviarAgora(numeroE164, mensagem));
  fila = tarefa.then(
    () => esperar(INTERVALO_MS),
    () => esperar(INTERVALO_MS)
  );
  return tarefa;
}

const SITE = (process.env.SITE_URL || "https://casadosdiscipulos.com.br").replace(/\/$/, "");
const LINK_ESCALA = `${SITE}/usuario/escala?ver=minhas`;
/** Avisa que ninguém lê as respostas deste número */
const RODAPE = "_Mensagem automática da Casa dos Discípulos. Não é preciso responder._";

/** Nomes dos campos extras da participação */
const LABELS_DETALHES = {
  musicas: "Músicas",
  tom: "Tom",
  observacoes: "Observações",
  equipamentos: "Equipamentos",
};

const FUSO = "America/Sao_Paulo";

/** Nome bonito da função: "violao" -> "Violão", "operador_som" -> "Operador de som" */
function nomeDaFuncao(valor) {
  const chave = String(valor || "").trim();
  if (!chave) return "";
  return SLOT_META[chave]?.nome || rotuloDeChave(chave);
}

/** Detalhes chegam como objeto ou como texto JSON */
function lerDetalhes(d) {
  if (!d) return null;
  if (typeof d === "object") return d;
  try {
    return JSON.parse(d);
  } catch {
    return null;
  }
}

/** "13h", "18h30" */
function horaCurta(data) {
  const [h, m] = new Date(data)
    .toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: FUSO })
    .split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

/** "domingo, 13 de dezembro" */
function diaPorExtenso(data) {
  return new Date(data).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: FUSO });
}

const diaIso = (data) => new Date(data).toLocaleDateString("en-CA", { timeZone: FUSO });

/**
 * "domingo, 13 de dezembro, às 18h30 (até 20h)". Se terminar em outro dia, diz qual.
 * O ano só aparece quando não é o ano atual.
 */
function quandoFmt(evento) {
  if (!evento?.data_hora) return null;
  const ano = new Date(evento.data_hora).toLocaleDateString("pt-BR", { year: "numeric", timeZone: FUSO });
  const anoAtual = new Date().toLocaleDateString("pt-BR", { year: "numeric", timeZone: FUSO });
  let txt = `${diaPorExtenso(evento.data_hora)}${ano !== anoAtual ? ` de ${ano}` : ""}, às ${horaCurta(evento.data_hora)}`;
  if (evento.data_hora_fim) {
    const mesmoDia = diaIso(evento.data_hora) === diaIso(evento.data_hora_fim);
    txt += mesmoDia
      ? ` (até ${horaCurta(evento.data_hora_fim)})`
      : ` (até ${diaPorExtenso(evento.data_hora_fim)}, ${horaCurta(evento.data_hora_fim)})`;
  }
  return txt;
}

/** Cada bloco é uma lista de linhas; blocos vazios somem e os demais ficam separados por linha em branco */
function montar(blocos) {
  return blocos
    .map((b) => (Array.isArray(b) ? b.filter(Boolean).join("\n") : b))
    .filter(Boolean)
    .join("\n\n");
}

const CABECALHO = "🏠 *Casa dos Discípulos*";
const saudacao = (usuario) => `Olá, *${(usuario.nome || "Discípulo").split(/\s+/)[0]}*! 👋`;

/** Linhas extras da participação (músicas, tom, observações...). Função e instrumento vão no cabeçalho. */
function linhasExtras(detalhes) {
  const d = lerDetalhes(detalhes);
  if (!d) return [];
  const linhas = [];
  for (const [chave, valor] of Object.entries(d)) {
    if (chave === "instrumento" || chave === "funcao") continue;
    if (valor === null || valor === undefined || String(valor).trim() === "") continue;
    const label = LABELS_DETALHES[chave] || chave.charAt(0).toUpperCase() + chave.slice(1).replace(/_/g, " ");
    linhas.push(`• ${label}: ${String(valor).trim()}`);
  }
  return linhas;
}

/** "Louvor — Vocal" ou só "Louvor" */
function funcaoFmt(area, detalhes) {
  const d = lerDetalhes(detalhes);
  const f = nomeDaFuncao(d?.instrumento || d?.funcao);
  return f && f.toLowerCase() !== String(area || "").toLowerCase() ? `${area} — *${f}*` : `*${area}*`;
}

/**
 * Onde a pessoa serve: uma função ("📍 Louvor — Vocal") ou várias (lista).
 * funcoes = [{ area, detalhes }]; sem ela usa areaNome/detalhes.
 */
function blocoFuncoes(areaNome, detalhes, funcoes) {
  if (funcoes?.length > 1) {
    return ["*Você vai servir em:*", ...funcoes.map((f) => `• ${funcaoFmt(f.area, f.detalhes)}`)];
  }
  const f = funcoes?.length === 1 ? funcoes[0] : { area: areaNome, detalhes };
  return f.area ? [`📍 ${funcaoFmt(f.area, f.detalhes)}`] : [];
}

const blocoExtras = (detalhes, funcoes) => {
  const d = funcoes?.length === 1 ? funcoes[0].detalhes : funcoes?.length > 1 ? null : detalhes;
  const l = linhasExtras(d);
  return l.length ? ["✨ *Sua participação:*", ...l] : [];
};

/**
 * Avisa que a pessoa foi escalada.
 * @param {Object} usuario - { nome, telefone }
 * @param {Object} evento - { titulo, data_hora, data_hora_fim, descricao }
 * @param {string} areaNome - Nome da área (ou resumo, se houver várias)
 * @param {Object} detalhesAtribuicao - { instrumento, funcao, musicas, tom, observacoes }
 * @param {Array<{area:string, detalhes:Object}>} [funcoes] - quando serve em mais de uma função no evento
 */
async function notificarEscalacao(usuario, evento, areaNome, detalhesAtribuicao = null, funcoes = null) {
  if (!usuario?.telefone) return { ok: false, error: "Usuário sem telefone" };
  const quando = quandoFmt(evento);
  const mensagem = montar([
    CABECALHO,
    [saudacao(usuario), `Você foi escalado(a) para *${evento?.titulo || "um evento"}*.`],
    [quando ? `📅 ${quando}` : null, ...blocoFuncoes(areaNome, detalhesAtribuicao, funcoes)],
    evento?.descricao ? `📝 ${evento.descricao}` : null,
    blocoExtras(detalhesAtribuicao, funcoes),
    `Veja todas as suas escalas: ${LINK_ESCALA}`,
    RODAPE,
  ]);
  return enviarMensagem(usuario.telefone, mensagem);
}

/**
 * Avisa que a função, o instrumento ou os detalhes da participação mudaram.
 */
async function notificarAtribuicaoAtualizada(usuario, evento, areaNome, detalhesNovos, funcoes = null) {
  if (!usuario?.telefone) return { ok: false, error: "Usuário sem telefone" };
  const quando = quandoFmt(evento);
  const mensagem = montar([
    CABECALHO,
    [saudacao(usuario), `⚠️ Sua participação em *${evento?.titulo || "um evento"}* foi *alterada*.`],
    [quando ? `📅 ${quando}` : null, ...blocoFuncoes(areaNome, detalhesNovos, funcoes)],
    blocoExtras(detalhesNovos, funcoes),
    `Confira no sistema: ${LINK_ESCALA}`,
    RODAPE,
  ]);
  return enviarMensagem(usuario.telefone, mensagem);
}

/**
 * Avisa que a pessoa saiu da escala.
 */
async function notificarAtribuicaoRemovida(usuario, evento, areaNome) {
  if (!usuario?.telefone) return { ok: false, error: "Usuário sem telefone" };
  const quando = quandoFmt(evento);
  const mensagem = montar([
    CABECALHO,
    [
      saudacao(usuario),
      `📋 Você foi *removido(a)* da escala de *${evento?.titulo || "um evento"}*${areaNome ? ` (${areaNome})` : ""}.`,
    ],
    quando ? `📅 ${quando}` : null,
    "Se tiver dúvidas, fale com a liderança do seu ministério.",
    RODAPE,
  ]);
  return enviarMensagem(usuario.telefone, mensagem);
}

/**
 * Avisa que o evento mudou (data, horário, local, áreas).
 * detalhesAtribuicao === null com várias funções/áreas reformuladas: pede para conferir no sistema.
 */
async function notificarEventoAtualizado(usuario, evento, areaNome, detalhesAtribuicao, funcoes = null) {
  if (!usuario?.telefone) return { ok: false, error: "Usuário sem telefone" };
  const quando = quandoFmt(evento);
  const titulo = evento?.titulo || "um evento";
  const reformulado = detalhesAtribuicao === null && !funcoes && !areaNome;
  const aviso = reformulado
    ? `🔄 O evento *${titulo}* mudou, e as áreas foram reorganizadas. Confira no sistema se você continua escalado(a).`
    : `🔄 O evento *${titulo}* foi *atualizado*. Você continua escalado(a).`;
  const mensagem = montar([
    CABECALHO,
    [saudacao(usuario), aviso],
    [quando ? `📅 ${quando}` : null, ...(reformulado ? [] : blocoFuncoes(areaNome, detalhesAtribuicao, funcoes))],
    evento?.descricao ? `📝 ${evento.descricao}` : null,
    reformulado ? null : blocoExtras(detalhesAtribuicao, funcoes),
    `Confira no sistema: ${LINK_ESCALA}`,
    RODAPE,
  ]);
  return enviarMensagem(usuario.telefone, mensagem);
}

/**
 * Envia notificação de evento cancelado/removido
 */
async function notificarEventoCancelado(usuario, eventoTitulo, dataFmt) {
  if (!usuario?.telefone) return { ok: false, error: "Usuário sem telefone" };
  const mensagem = montar([
    CABECALHO,
    [
      saudacao(usuario),
      `❌ O evento *${eventoTitulo}*${dataFmt ? ` (${dataFmt})` : ""} foi *cancelado* e saiu da escala.`,
    ],
    "Você não precisa se apresentar. Se tiver dúvidas, fale com a liderança.",
    RODAPE,
  ]);
  return enviarMensagem(usuario.telefone, mensagem);
}

/** "dom, 06/12 · 18h30" */
function dataCurta(evento) {
  const dia = new Date(evento.data_hora)
    .toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: FUSO })
    .replace(/\./g, "")
    .replace(/,\s*/, ", ")
    .replace(/^(\S+)\s+/, "$1, ")
    .replace(/,,/, ",");
  return `${dia} · ${horaCurta(evento.data_hora)}`;
}

const MAX_ITENS_POR_BLOCO = 25;

function blocoDeEventos(titulo, itens, comFuncao) {
  if (!itens?.length) return null;
  const ordenados = [...itens].sort((x, y) => new Date(x.evento.data_hora) - new Date(y.evento.data_hora));
  const linhas = [];
  for (const it of ordenados.slice(0, MAX_ITENS_POR_BLOCO)) {
    linhas.push(`• *${dataCurta(it.evento)}* — ${it.evento.titulo}`);
    if (comFuncao) {
      for (const f of it.funcoes || []) linhas.push(`   ${funcaoFmt(f.area, f.detalhes)}`);
    }
  }
  if (ordenados.length > MAX_ITENS_POR_BLOCO) {
    linhas.push(`… e mais ${ordenados.length - MAX_ITENS_POR_BLOCO}. Veja tudo no sistema.`);
  }
  return [titulo, ...linhas];
}

/**
 * UMA mensagem por pessoa com tudo o que mudou na escala dela (publicação ou envio de avisos em espera).
 * novas/alteradas/removidas = [{ evento, funcoes: [{ area, detalhes }] }]
 */
async function notificarResumoEscala(usuario, { cabecalho, novas = [], alteradas = [], removidas = [] }) {
  if (!usuario?.telefone) return { ok: false, error: "Usuário sem telefone" };
  if (!novas.length && !alteradas.length && !removidas.length) return { ok: false, error: "Nada a avisar" };
  const secoes = [
    blocoDeEventos(novas.length && (alteradas.length || removidas.length) ? "*Você foi escalado(a):*" : null, novas, true),
    blocoDeEventos(alteradas.length ? "*Sua participação mudou:*" : null, alteradas, true),
    blocoDeEventos(removidas.length ? "*Você saiu da escala de:*" : null, removidas, false),
  ];
  // Quando só há escalas novas, o cabeçalho já diz isso e a lista vem direto
  const soNovas = novas.length && !alteradas.length && !removidas.length;
  const lista = soNovas ? [blocoDeEventos(null, novas, true)] : secoes;
  const mensagem = montar([
    CABECALHO,
    [saudacao(usuario), cabecalho || "Sua escala foi atualizada:"],
    ...lista.map((b) => (b ? b.filter(Boolean) : null)),
    `Veja todas as suas escalas: ${LINK_ESCALA}`,
    RODAPE,
  ]);
  return enviarMensagem(usuario.telefone, mensagem);
}

/**
 * Envia lembrete semanal de módulos pendentes (Escola de Discípulos)
 * @param {Object} usuario - { nome, telefone }
 * @param {Array<{ titulo: string }>} modulosPendentes - Módulos obrigatórios pendentes
 */
async function notificarModulosPendentes(usuario, modulosPendentes) {
  if (!usuario?.telefone) return { ok: false, error: "Usuário sem telefone" };
  if (!modulosPendentes?.length) return { ok: false, error: "Nenhum módulo pendente" };
  const n = modulosPendentes.length;
  const mensagem = montar([
    CABECALHO,
    [saudacao(usuario), `📚 Lembrete da Escola de Discípulos: você tem *${n} ${n === 1 ? "módulo pendente" : "módulos pendentes"}*:`],
    modulosPendentes.map((m) => `• ${m.titulo}`),
    `Continue de onde parou: ${SITE}/usuario/modulos`,
    RODAPE,
  ]);
  return enviarMensagem(usuario.telefone, mensagem);
}

export default {
  enviarMensagem,
  estaConectado,
  iniciarMonitor,
  checarConexao,
  situacao,
  notificarEscalacao,
  notificarAtribuicaoAtualizada,
  notificarAtribuicaoRemovida,
  notificarEventoAtualizado,
  notificarEventoCancelado,
  notificarModulosPendentes,
  notificarResumoEscala,
  normalizarTelefone,
  estaConfigurado,
};
