import { Router } from "express";
import Joi from "joi";
import { rateLimit } from "express-rate-limit";
import verificarToken from "../middlewares/authMiddleware.js";
import { adminOnly } from "../middlewares/checkRole.js";
import validate from "../middlewares/validate.js";
import VerificacaoService from "../services/VerificacaoService.js";
import { ValidationError } from "../utils/AppError.js";
import { canaisDisponiveis } from "../services/VerificacaoService.js";

/**
 * Verificação do e-mail da própria conta (/api/verificacao).
 * Além dos limites por pessoa (no serviço), há um limite por IP nas ações que enviam ou conferem código.
 */
const router = Router();

const limitePorIp = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "production" ? 40 : 400,
  message: { error: "Muitas tentativas. Aguarde alguns minutos e tente de novo." },
});

const canal = (req, _res, next) =>
  req.params.canal === "email" ? next() : next(new ValidationError("Canal inválido"));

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

// Secretaria: o envio de e-mail está funcionando?
router.get("/canais", adminOnly, (_req, res) => {
  res.json(canaisDisponiveis());
});

export default router;
