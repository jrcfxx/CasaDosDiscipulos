import { Router } from "express";
import Joi from "joi";
import { rateLimit } from "express-rate-limit";
import verificarToken from "../middlewares/authMiddleware.js";
import { adminOnly } from "../middlewares/checkRole.js";
import validate from "../middlewares/validate.js";
import VerificacaoService from "../services/VerificacaoService.js";
import { ValidationError } from "../utils/AppError.js";
import UsuarioService from "../services/UsuarioService.js";
import WhatsAppService from "../services/WhatsAppService.js";
import { canaisDisponiveis } from "../services/VerificacaoService.js";

/**
 * Verificação de e-mail e WhatsApp da própria conta (/api/verificacao).
 * Além dos limites por pessoa (no serviço), há um limite por IP nas ações que enviam ou conferem código.
 */
const router = Router();

const limitePorIp = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "production" ? 40 : 400,
  message: { error: "Muitas tentativas. Aguarde alguns minutos e tente de novo." },
});

const canal = (req, _res, next) =>
  ["email", "whatsapp"].includes(req.params.canal) ? next() : next(new ValidationError("Canal inválido"));

const codigoSchema = Joi.object({
  codigo: Joi.string().trim().pattern(/^\d{6}$/).required().messages({
    "string.pattern.base": "O código tem 6 números.",
    "string.empty": "Digite o código.",
    "any.required": "Digite o código.",
  }),
});
const emailSchema = Joi.object({
  email: Joi.string().trim().email().max(255).required().messages({ "string.email": "Digite um e-mail válido.", "any.required": "Digite o e-mail." }),
  senha: Joi.string().max(128).required().messages({ "string.empty": "Digite sua senha.", "any.required": "Digite sua senha." }),
});
const telefoneSchema = Joi.object({
  telefone: Joi.string().trim().max(25).required().messages({ "string.empty": "Digite o número.", "any.required": "Digite o número." }),
});

router.use(verificarToken);

router.get("/", async (req, res, next) => {
  try {
    res.json(await VerificacaoService.status(req.usuario.id_usuario));
  } catch (e) {
    next(e);
  }
});

router.post("/:canal/enviar", limitePorIp, canal, async (req, res, next) => {
  try {
    res.json(await VerificacaoService.enviar(req.usuario.id_usuario, req.params.canal, req));
  } catch (e) {
    next(e);
  }
});

router.post("/:canal/confirmar", limitePorIp, canal, validate(codigoSchema), async (req, res, next) => {
  try {
    res.json(await VerificacaoService.confirmar(req.usuario.id_usuario, req.params.canal, req.body.codigo, req));
  } catch (e) {
    next(e);
  }
});

router.put("/email", limitePorIp, validate(emailSchema), async (req, res, next) => {
  try {
    res.json(await VerificacaoService.trocarEmail(req.usuario.id_usuario, req.body.email, req.body.senha, req));
  } catch (e) {
    next(e);
  }
});

router.put("/telefone", limitePorIp, validate(telefoneSchema), async (req, res, next) => {
  try {
    res.json(await VerificacaoService.trocarTelefone(req.usuario.id_usuario, req.body.telefone, req));
  } catch (e) {
    next(e);
  }
});

router.post("/whatsapp/dispensar", async (req, res, next) => {
  try {
    res.json(await VerificacaoService.dispensarWhatsApp(req.usuario.id_usuario, req));
  } catch (e) {
    next(e);
  }
});

// Secretaria: os canais estão funcionando? (WhatsApp da Casa conectado, e-mail configurado)
router.get("/canais", adminOnly, async (req, res, next) => {
  try {
    const whatsapp = WhatsAppService.situacao();
    if (whatsapp.configurado && req.query.atualizar) await WhatsAppService.checarConexao();
    res.json({ ...canaisDisponiveis(), whatsapp_detalhe: WhatsAppService.situacao() });
  } catch (e) {
    next(e);
  }
});

// Secretaria: voltar a pedir o WhatsApp de quem declarou que não usa
router.post("/usuarios/:id/retirar-dispensa", adminOnly, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new ValidationError("Usuário inválido");
    await UsuarioService.getById(id); // 404 se não existir
    await VerificacaoService.retirarDispensa(id, req);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export default router;
