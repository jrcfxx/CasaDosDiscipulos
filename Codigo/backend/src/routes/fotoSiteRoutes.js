import { Router } from "express";
import Joi from "joi";
import verificarToken from "../middlewares/authMiddleware.js";
import { adminOnly } from "../middlewares/checkRole.js";
import validate from "../middlewares/validate.js";
import receberFoto from "../middlewares/receberFoto.js";
import limiteUpload from "../middlewares/limiteUpload.js";
import FotoSiteService from "../services/FotoSiteService.js";
import { ValidationError } from "../utils/AppError.js";

/**
 * Fotos do site (/api/fotos-site).
 *  GET  /                          público: fotos trocadas pela administração
 *  GET  /admin                     admin: todos os lugares, foto em uso e anteriores
 *  POST /:chave                    admin: nova foto (multipart "foto" + foco_x, foco_y, descricao)
 *  PATCH /:chave                   admin: só enquadramento/descrição
 *  POST /:chave/anteriores/:id     admin: voltar a uma foto anterior
 *  DELETE /:chave                  admin: voltar à foto original
 */
const router = Router();

const ajusteSchema = Joi.object({
  foco_x: Joi.number().min(0).max(100),
  foco_y: Joi.number().min(0).max(100),
  descricao: Joi.string().allow("").max(200).messages({ "string.max": "A descrição pode ter até 200 caracteres." }),
});

// Público (as fotos aparecem para quem visita o site)
router.get("/", async (req, res, next) => {
  try {
    res.json(await FotoSiteService.emUso());
  } catch (e) {
    next(e);
  }
});

router.get("/admin", verificarToken, adminOnly, async (req, res, next) => {
  try {
    res.json(await FotoSiteService.paraAdmin());
  } catch (e) {
    next(e);
  }
});

router.post("/:chave", verificarToken, adminOnly, limiteUpload, receberFoto, async (req, res, next) => {
  try {
    const { error, value } = ajusteSchema.validate(req.body || {}, { stripUnknown: true });
    if (error) throw new ValidationError(error.details[0].message);
    res.json(await FotoSiteService.trocar(req.params.chave, req.file, value, req));
  } catch (e) {
    next(e);
  }
});

router.patch("/:chave", verificarToken, adminOnly, validate(ajusteSchema), async (req, res, next) => {
  try {
    res.json(await FotoSiteService.ajustar(req.params.chave, req.body, req));
  } catch (e) {
    next(e);
  }
});

router.post("/:chave/anteriores/:id", verificarToken, adminOnly, async (req, res, next) => {
  try {
    res.json(await FotoSiteService.usarAnterior(req.params.chave, req.params.id, req));
  } catch (e) {
    next(e);
  }
});

router.delete("/:chave", verificarToken, adminOnly, async (req, res, next) => {
  try {
    res.json(await FotoSiteService.voltarOriginal(req.params.chave, req));
  } catch (e) {
    next(e);
  }
});

export default router;
