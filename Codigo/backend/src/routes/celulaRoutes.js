import { Router } from "express";
import CelulaController from "../controllers/CelulaController.js";
import validate from "../middlewares/validate.js";
import verificarToken from "../middlewares/authMiddleware.js";
import { adminOnly } from "../middlewares/checkRole.js";
import receberFoto from "../middlewares/receberFoto.js";
import limiteUpload from "../middlewares/limiteUpload.js";
import CelulaFotoService from "../services/CelulaFotoService.js";
import {
  createCelulaSchema,
  updateCelulaSchema,
} from "../validations/celulaValidation.js";

const router = Router();

// Público — listagem de células ativas (página Encontre sua Célula)
// Pública: só bairro/cidade e nomes dos líderes (o endereço completo é só para quem está logado)
router.get("/publicas", CelulaController.publicas);

router.use(verificarToken);

router.get("/ativas", CelulaController.active);

router.get("/lider/:idLider", CelulaController.byLider);
router.get("/", CelulaController.index);
router.get("/:id", CelulaController.show);
router.post("/", adminOnly, validate(createCelulaSchema), CelulaController.store);
router.put("/:id", adminOnly, validate(updateCelulaSchema), CelulaController.update);
router.delete("/:id", adminOnly, CelulaController.destroy);

// Foto da célula (cartão na página pública "Células")
router.post("/:id/foto", adminOnly, limiteUpload, receberFoto, async (req, res, next) => {
  try {
    res.json(await CelulaFotoService.trocar(req.params.id, req.file, req));
  } catch (e) {
    next(e);
  }
});
router.delete("/:id/foto", adminOnly, async (req, res, next) => {
  try {
    res.json(await CelulaFotoService.remover(req.params.id, req));
  } catch (e) {
    next(e);
  }
});

export default router;
