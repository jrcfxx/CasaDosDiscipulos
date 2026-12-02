/**
 * Verificação de e-mail e WhatsApp por código de 6 dígitos.
 *
 * Segurança:
 *  - código gerado com aleatoriedade criptográfica (crypto.randomInt);
 *  - no banco fica só o HMAC-SHA256 do código, amarrado à pessoa, ao canal e ao destino
 *    (um código enviado para um e-mail não confirma outro);
 *  - vale 10 minutos, aceita no máximo 5 tentativas e um código novo invalida o anterior;
 *  - reenvio só depois de 60 s e no máximo 5 envios por hora por canal (além do limite por IP);
 *  - comparação em tempo constante; mensagens de erro não revelam o código nem detalhes internos;
 *  - mudar o e-mail ou o telefone zera a verificação daquele contato (ver UsuarioService.update);
 *  - tudo fica no registro de segurança (sem o código).
 *
 * Só é exigido o canal que está funcionando: sem SMTP ou sem WhatsApp conectado, ninguém fica preso.
 */
import crypto from "node:crypto";
import knex from "../database/index.js";
import EmailService, { modoConsole } from "./EmailService.js";
import WhatsAppService from "./WhatsAppService.js";
import RegistroSegurancaService, { EVENTOS, ipDaRequisicao } from "./RegistroSegurancaService.js";
import { ValidationError, TooManyRequestsError, ConflictError, UnauthorizedError } from "../utils/AppError.js";
import { normalizarTelefone } from "../utils/formatUtils.js";
import bcrypt from "bcrypt";

export const VALIDADE_MIN = 10;
const MAX_TENTATIVAS = 5;
const INTERVALO_REENVIO_SEG = 60;
const MAX_ENVIOS_POR_HORA = 5;

export const CANAIS = ["email", "whatsapp"];

/** WhatsApp pode ser exigido? (celular da Casa conectado agora, ou modo console em desenvolvimento) */
function whatsappDisponivel() {
  return WhatsAppService.estaConectado() || modoConsole();
}

export function canaisDisponiveis() {
  return { email: EmailService.disponivel(), whatsapp: whatsappDisponivel() };
}

/**
 * O que falta a pessoa confirmar (só canais funcionando).
 * O WhatsApp não é exigido de quem declarou que não usa.
 */
export function contatosPendentes(usuario) {
  if (!usuario) return [];
  const disp = canaisDisponiveis();
  const falta = [];
  if (disp.email && !usuario.email_verificado_em) falta.push("email");
  if (disp.whatsapp && !usuario.telefone_verificado_em && !usuario.whatsapp_dispensado_em) falta.push("whatsapp");
  return falta;
}

function chaveHmac() {
  const segredo = process.env.CHAVE_CRIPTOGRAFIA || process.env.JWT_SECRET;
  if (!segredo) throw new Error("Sem segredo para os códigos de verificação");
  return crypto.createHash("sha256").update(`verificacao-contato:${segredo}`).digest();
}

export function hashDoCodigo(id_usuario, canal, destino, codigo) {
  return crypto
    .createHmac("sha256", chaveHmac())
    .update(`${id_usuario}|${canal}|${String(destino).toLowerCase()}|${codigo}`)
    .digest("hex");
}

export function gerarCodigo() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

function iguais(a, b) {
  const x = Buffer.from(String(a), "hex");
  const y = Buffer.from(String(b), "hex");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** "(31) 99999-0000" a partir de 5531999990000 */
export function formatarTelefone(e164) {
  const d = String(e164 || "").replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

async function carregarUsuario(id_usuario) {
  const u = await knex("usuario")
    .where({ id_usuario })
    .select(
      "id_usuario", "nome", "email", "telefone", "senha",
      "email_verificado_em", "telefone_verificado_em", "whatsapp_dispensado_em"
    )
    .first();
  if (!u) throw new UnauthorizedError("Faça login para continuar.");
  return u;
}

/** Destino atual do canal (o código vale só para ele) */
function destinoDe(usuario, canal) {
  if (canal === "email") return String(usuario.email || "").trim().toLowerCase();
  return normalizarTelefone(usuario.telefone) || "";
}

/** Segundos até poder pedir outro código (0 = já pode) e envios na última hora */
async function situacaoDeEnvio(id_usuario, canal) {
  const [[linha]] = await knex.raw(
    `SELECT
       GREATEST(0, ? - TIMESTAMPDIFF(SECOND, MAX(criado_em), NOW())) AS espera,
       SUM(criado_em > NOW() - INTERVAL 1 HOUR) AS na_hora,
       TIMESTAMPDIFF(SECOND, MIN(CASE WHEN criado_em > NOW() - INTERVAL 1 HOUR THEN criado_em END), NOW()) AS idade_mais_antiga
     FROM verificacao_contato WHERE id_usuario = ? AND canal = ?`,
    [INTERVALO_REENVIO_SEG, id_usuario, canal]
  );
  const naHora = Number(linha?.na_hora || 0);
  const esperaHora = naHora >= MAX_ENVIOS_POR_HORA ? Math.max(0, 3600 - Number(linha?.idade_mais_antiga || 0)) : 0;
  return { espera: Math.max(Number(linha?.espera || 0), esperaHora), naHora };
}

async function codigoAtivo(id_usuario, canal, destino) {
  return knex("verificacao_contato")
    .where({ id_usuario, canal, destino })
    .whereNull("usado_em")
    .whereNull("invalidado_em")
    .where("expira_em", ">", knex.fn.now())
    .where("tentativas", "<", MAX_TENTATIVAS)
    .orderBy("criado_em", "desc")
    .first();
}

const VerificacaoService = {
  /** Situação da pessoa: o que já confirmou, o que falta e quando pode reenviar */
  async status(id_usuario) {
    const u = await carregarUsuario(id_usuario);
    const disp = canaisDisponiveis();
    const [envEmail, envWhats] = await Promise.all([situacaoDeEnvio(id_usuario, "email"), situacaoDeEnvio(id_usuario, "whatsapp")]);
    const [ativoEmail, ativoWhats] = await Promise.all([
      codigoAtivo(id_usuario, "email", destinoDe(u, "email")),
      destinoDe(u, "whatsapp") ? codigoAtivo(id_usuario, "whatsapp", destinoDe(u, "whatsapp")) : null,
    ]);
    return {
      pendentes: contatosPendentes(u),
      validade_min: VALIDADE_MIN,
      email: {
        disponivel: disp.email,
        endereco: u.email,
        verificado: Boolean(u.email_verificado_em),
        verificado_em: u.email_verificado_em,
        codigo_enviado: Boolean(ativoEmail),
        reenviar_em_seg: envEmail.espera,
      },
      whatsapp: {
        disponivel: disp.whatsapp,
        telefone: u.telefone ? formatarTelefone(u.telefone) : null,
        verificado: Boolean(u.telefone_verificado_em),
        verificado_em: u.telefone_verificado_em,
        dispensado: Boolean(u.whatsapp_dispensado_em),
        codigo_enviado: Boolean(ativoWhats),
        reenviar_em_seg: envWhats.espera,
      },
    };
  },

  /** Gera e envia um código novo (invalida os anteriores do mesmo canal) */
  async enviar(id_usuario, canal, req) {
    if (!CANAIS.includes(canal)) throw new ValidationError("Canal inválido");
    if (!canaisDisponiveis()[canal]) {
      throw new ValidationError(canal === "email" ? "O envio de e-mails está fora do ar no momento." : "O WhatsApp da Casa está fora do ar no momento.");
    }
    const u = await carregarUsuario(id_usuario);
    const destino = destinoDe(u, canal);
    if (!destino) throw new ValidationError("Cadastre um número de WhatsApp com DDD para receber o código.");
    if (canal === "email" && u.email_verificado_em) return { ja_verificado: true };
    if (canal === "whatsapp" && u.telefone_verificado_em) return { ja_verificado: true };

    const { espera } = await situacaoDeEnvio(id_usuario, canal);
    if (espera > 0) {
      const erro = new TooManyRequestsError(
        espera > 90
          ? `Você pediu códigos demais. Tente de novo em ${Math.ceil(espera / 60)} minutos.`
          : `Aguarde ${espera} segundos para pedir outro código.`
      );
      erro.codigo = "AGUARDE";
      erro.esperaSeg = espera;
      throw erro;
    }

    const codigo = gerarCodigo();
    let idNovo;
    await knex.transaction(async (trx) => {
      await trx("verificacao_contato")
        .where({ id_usuario, canal })
        .whereNull("usado_em")
        .whereNull("invalidado_em")
        .update({ invalidado_em: trx.fn.now() });
      [idNovo] = await trx("verificacao_contato").insert({
        id_usuario,
        canal,
        destino,
        codigo_hash: hashDoCodigo(id_usuario, canal, destino, codigo),
        expira_em: trx.raw("NOW() + INTERVAL ? MINUTE", [VALIDADE_MIN]),
        ip: ipDaRequisicao(req),
      });
    });

    const r =
      canal === "email"
        ? await EmailService.enviarCodigo(destino, { nome: u.nome, codigo, minutos: VALIDADE_MIN })
        : await enviarWhatsApp(destino, u.nome, codigo);

    await RegistroSegurancaService.registrar(req, {
      evento: EVENTOS.VERIFICACAO_CODIGO_ENVIADO,
      id_usuario,
      id_ator: id_usuario,
      detalhes: { canal, enviado: r.ok },
    });

    if (!r.ok) {
      // Não conta como envio: libera pedir de novo
      await knex("verificacao_contato").where({ id: idNovo }).del();
      if (r.semWhatsApp) {
        const erro = new ValidationError(
          "Esse número não tem WhatsApp. Confira o número em \"Corrigir\" ou, se você não usa WhatsApp, toque em \"Não uso WhatsApp\"."
        );
        erro.codigo = "SEM_WHATSAPP";
        throw erro;
      }
      throw new ValidationError(
        canal === "email"
          ? "Não conseguimos enviar o e-mail agora. Confira o endereço ou tente de novo em instantes."
          : "Não conseguimos enviar a mensagem no WhatsApp agora. Confira o número ou tente de novo em instantes."
      );
    }
    return { enviado: true, reenviar_em_seg: INTERVALO_REENVIO_SEG, validade_min: VALIDADE_MIN };
  },

  /** Confere o código digitado */
  async confirmar(id_usuario, canal, codigoDigitado, req) {
    if (!CANAIS.includes(canal)) throw new ValidationError("Canal inválido");
    const codigo = String(codigoDigitado || "").replace(/\D/g, "");
    if (codigo.length !== 6) throw new ValidationError("O código tem 6 números.");

    const u = await carregarUsuario(id_usuario);
    const destino = destinoDe(u, canal);
    const ativo = destino ? await codigoAtivo(id_usuario, canal, destino) : null;
    if (!ativo) {
      const erro = new ValidationError("Este código expirou ou não vale mais. Peça um código novo.");
      erro.codigo = "CODIGO_EXPIRADO";
      throw erro;
    }

    const certo = iguais(ativo.codigo_hash, hashDoCodigo(id_usuario, canal, destino, codigo));
    if (!certo) {
      // Conta a tentativa de forma atômica (duas requisições juntas não "ganham" tentativas extras)
      await knex("verificacao_contato").where({ id: ativo.id }).increment("tentativas", 1);
      const restantes = MAX_TENTATIVAS - (Number(ativo.tentativas) + 1);
      await RegistroSegurancaService.registrar(req, {
        evento: EVENTOS.VERIFICACAO_CODIGO_ERRADO,
        id_usuario,
        id_ator: id_usuario,
        detalhes: { canal, restantes: Math.max(0, restantes) },
      });
      const erro = new ValidationError(
        restantes > 0
          ? `Código incorreto. ${restantes === 1 ? "Resta 1 tentativa" : `Restam ${restantes} tentativas`}.`
          : "Código incorreto. Por segurança, peça um código novo."
      );
      erro.codigo = restantes > 0 ? "CODIGO_INCORRETO" : "CODIGO_EXPIRADO";
      throw erro;
    }

    const coluna = canal === "email" ? "email_verificado_em" : "telefone_verificado_em";
    await knex.transaction(async (trx) => {
      const marcados = await trx("verificacao_contato").where({ id: ativo.id }).whereNull("usado_em").update({ usado_em: trx.fn.now() });
      if (!marcados) throw new ValidationError("Este código já foi usado. Peça um código novo.");
      const extras = canal === "whatsapp" ? { whatsapp_dispensado_em: null } : {};
      await trx("usuario").where({ id_usuario }).update({ [coluna]: trx.fn.now(), ...extras });
    });
    await RegistroSegurancaService.registrar(req, {
      evento: EVENTOS.CONTATO_VERIFICADO,
      id_usuario,
      id_ator: id_usuario,
      detalhes: { canal },
    });
    return this.status(id_usuario);
  },

  /** Corrigir o próprio e-mail na tela de verificação (é o login: pede a senha) */
  async trocarEmail(id_usuario, emailNovo, senha, req) {
    const email = String(emailNovo || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 255) throw new ValidationError("Digite um e-mail válido.");
    const u = await carregarUsuario(id_usuario);
    if (!senha || !(await bcrypt.compare(String(senha), u.senha))) {
      throw new ValidationError("Senha incorreta. Para trocar o e-mail de acesso, confirme com a sua senha.");
    }
    if (email === String(u.email).toLowerCase()) return this.status(id_usuario);
    const outro = await knex("usuario").whereRaw("LOWER(email) = ?", [email]).whereNot({ id_usuario }).first("id_usuario");
    if (outro) throw new ConflictError("Este e-mail já está em uso por outra conta. Fale com a secretaria se ele for seu.");
    await knex("usuario").where({ id_usuario }).update({ email, email_verificado_em: null });
    await knex("verificacao_contato").where({ id_usuario, canal: "email" }).whereNull("usado_em").update({ invalidado_em: knex.fn.now() });
    await RegistroSegurancaService.registrar(req, { evento: EVENTOS.EMAIL_ALTERADO, id_usuario, id_ator: id_usuario, detalhes: { na_verificacao: true } });
    return this.status(id_usuario);
  },

  /** Corrigir/cadastrar o próprio WhatsApp na tela de verificação */
  async trocarTelefone(id_usuario, telefoneNovo, req) {
    const telefone = normalizarTelefone(telefoneNovo);
    if (!telefone) throw new ValidationError("Digite o número com DDD, só números (ex.: 31999990000).");
    const u = await carregarUsuario(id_usuario);
    if (telefone !== normalizarTelefone(u.telefone)) {
      await knex("usuario").where({ id_usuario }).update({ telefone, telefone_verificado_em: null, whatsapp_dispensado_em: null });
      await knex("verificacao_contato").where({ id_usuario, canal: "whatsapp" }).whereNull("usado_em").update({ invalidado_em: knex.fn.now() });
      await RegistroSegurancaService.registrar(req, { evento: EVENTOS.TELEFONE_ALTERADO, id_usuario, id_ator: id_usuario, detalhes: { na_verificacao: true } });
    }
    return this.status(id_usuario);
  },

  /** "Não uso WhatsApp": libera só com o e-mail; a secretaria vê e pode desfazer */
  async dispensarWhatsApp(id_usuario, req) {
    await knex("usuario").where({ id_usuario }).update({ whatsapp_dispensado_em: knex.fn.now() });
    await knex("verificacao_contato").where({ id_usuario, canal: "whatsapp" }).whereNull("usado_em").update({ invalidado_em: knex.fn.now() });
    await RegistroSegurancaService.registrar(req, { evento: EVENTOS.WHATSAPP_DISPENSADO, id_usuario, id_ator: id_usuario });
    return this.status(id_usuario);
  },

  /** Secretaria: volta a pedir a verificação do WhatsApp de quem tinha dispensado */
  async retirarDispensa(id_usuario, req) {
    await knex("usuario").where({ id_usuario }).update({ whatsapp_dispensado_em: null });
    await RegistroSegurancaService.registrar(req, {
      evento: EVENTOS.WHATSAPP_DISPENSA_RETIRADA,
      id_usuario,
      id_ator: req?.usuario?.id_usuario ?? null,
    });
  },
};

async function enviarWhatsApp(destino, nome, codigo) {
  const primeiro = String(nome || "").trim().split(/\s+/)[0] || "discípulo";
  const texto = [
    `*Casa dos Discípulos*`,
    "",
    `Olá, ${primeiro}! Seu código para confirmar este WhatsApp é:`,
    "",
    `*${codigo}*`,
    "",
    `Ele vale por ${VALIDADE_MIN} minutos. Não compartilhe com ninguém: a Casa nunca pede este código.`,
    "Se não foi você, ignore esta mensagem.",
  ].join("\n");
  if (!WhatsAppService.estaConectado()) {
    if (modoConsole()) {
      console.log(`[WhatsApp · desenvolvimento] Código para ${String(destino).slice(0, 4)}*****: ${codigo}`);
      return { ok: true };
    }
    return { ok: false, error: "WhatsApp não configurado" };
  }
  // Fura a fila dos avisos: a pessoa está esperando o código na tela
  return WhatsAppService.enviarMensagem(destino, texto, { prioridade: true });
}

export default VerificacaoService;
