import { Router } from "express";
import multer from "multer";
import Joi from "joi";
import verificarToken from "../middlewares/authMiddleware.js";
import { adminOnly } from "../middlewares/checkRole.js";
import validate from "../middlewares/validate.js";
import FotoSiteService from "../services/FotoSiteService.js";
import { extensaoPermitida } from "../config/uploadSeguro.js";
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

const TAMANHO_MAXIMO = 15 * 1024 * 1024;
const enviar = multer({
  // Fica na memória: o arquivo como veio nunca é gravado (o serviço regrava a imagem)
  storage: multer.memoryStorage(),
  limits: { fileSize: TAMANHO_MAXIMO, files: 1, fields: 6, fieldSize: 1024 },
  fileFilter: (req, file, cb) => {
    if (!extensaoPermitida(file.originalname, [".jpg", ".jpeg", ".png", ".webp"])) {
      return cb(new ValidationError("Envie uma foto em JPG, PNG ou WebP."));
    }
    cb(null, true);
  },
}).single("foto");

/** Erros do multer em linguagem simples */
const receberFoto = (req, res, next) =>
  enviar(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") return next(new ValidationError("A foto passa de 15 MB. Escolha uma menor ou reduza o tamanho."));
    if (err instanceof multer.MulterError) return next(new ValidationError("Não foi possível receber a foto. Tente de novo."));
    next(err);
  });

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

router.post("/:chave", verificarToken, adminOnly, receberFoto, async (req, res, next) => {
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
