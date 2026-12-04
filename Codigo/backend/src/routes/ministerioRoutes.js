import { Router } from "express";
import MinisterioController from "../controllers/MinisterioController.js";
import verificarToken from "../middlewares/authMiddleware.js";
import { adminOnly, adminAndLeader } from "../middlewares/checkRole.js";
import validate from "../middlewares/validate.js";
import {
  createMinisterioSchema,
  updateMinisterioSchema,
  estruturaMinisterioSchema,
} from "../validations/ministerioValidation.js";

const router = Router();
router.use(verificarToken);

// Funções e campos de todos os ministérios (rótulos e formulários da escala: todos os logados veem)
router.get("/estrutura", MinisterioController.estruturas);

// Tela "Ministérios": admin vê todos; líder, os que lidera
router.get("/gestao", adminAndLeader, MinisterioController.gestao);
// Pessoas que podem entrar na equipe (nome e id)
router.get("/pessoas", adminAndLeader, MinisterioController.pessoas);

// Leitura: admin e líderes (escala precisa da lista de ministérios)
router.get("/", adminAndLeader, MinisterioController.index);

// Do próprio ministério (líder) ou de qualquer um (admin) — conferido no controller
router.get("/:id/participantes", adminAndLeader, MinisterioController.participantes);
router.put("/:id/participantes", adminAndLeader, (req, res, next) => {
  req.body = req.body || {};
  if (Array.isArray(req.body)) req.body = { id_usuarios: req.body };
  next();
}, MinisterioController.setParticipantes);
router.get("/:id/estrutura", adminAndLeader, MinisterioController.estrutura);
router.put("/:id/estrutura", adminAndLeader, validate(estruturaMinisterioSchema), MinisterioController.salvarEstrutura);
router.get("/:id", adminAndLeader, MinisterioController.show);

// Criar e excluir: só admin. Editar: admin tudo; líder só a descrição do próprio (no controller)
router.post("/", adminOnly, validate(createMinisterioSchema), MinisterioController.store);
router.put("/:id", adminAndLeader, validate(updateMinisterioSchema), MinisterioController.update);
router.delete("/:id", adminOnly, MinisterioController.destroy);

export default router;
