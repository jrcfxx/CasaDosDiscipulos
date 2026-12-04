import MinisterioService from "../services/MinisterioService.js";
import EstruturaMinisterioService from "../services/EstruturaMinisterioService.js";
import { USER_TYPES } from "../utils/constants.js";

const MinisterioController = {
  async index(req, res, next) {
    try {
      const incluirInativos = req.query.incluirInativos === "true" || req.query.incluirInativos === "1";
      const data = await MinisterioService.getAll(incluirInativos);
      res.json(data);
    } catch (err) {
      next(err);
    }
  },

  async show(req, res, next) {
    try {
      const data = await MinisterioService.getById(req.params.id);
      res.json(data);
    } catch (err) {
      next(err);
    }
  },

  async store(req, res, next) {
    try {
      const data = await MinisterioService.create(req.body);
      res.status(201).json(data);
    } catch (err) {
      next(err);
    }
  },

  async update(req, res, next) {
    try {
      await EstruturaMinisterioService.exigirEdicao(req.usuario, req.params.id);
      // Líder muda só a descrição do próprio ministério; nome, líderes, ativo e paralelismo são do admin
      const dados =
        req.usuario.tipo === USER_TYPES.ADMIN
          ? req.body
          : req.body.descricao !== undefined
            ? { descricao: req.body.descricao }
            : {};
      const data = await MinisterioService.update(req.params.id, dados);
      res.json(data);
    } catch (err) {
      next(err);
    }
  },

  async destroy(req, res, next) {
    try {
      await MinisterioService.delete(req.params.id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },

  async participantes(req, res, next) {
    try {
      await EstruturaMinisterioService.exigirEdicao(req.usuario, req.params.id);
      const data = await MinisterioService.getParticipantes(req.params.id);
      res.json(data);
    } catch (err) {
      next(err);
    }
  },

  async setParticipantes(req, res, next) {
    try {
      await EstruturaMinisterioService.exigirEdicao(req.usuario, req.params.id);
      await MinisterioService.setParticipantes(req.params.id, req.body.id_usuarios || []);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },

  /** GET /api/ministerios/estrutura — funções e campos de todos os ministérios ativos */
  async estruturas(req, res, next) {
    try {
      res.json(await EstruturaMinisterioService.listarTodas());
    } catch (err) {
      next(err);
    }
  },

  /** GET /api/ministerios/gestao — ministérios que o usuário pode editar, completos */
  async gestao(req, res, next) {
    try {
      res.json(await MinisterioService.listarParaGestao(req.usuario));
    } catch (err) {
      next(err);
    }
  },

  /** GET /api/ministerios/pessoas — quem pode entrar numa equipe (usuários ativos) */
  async pessoas(req, res, next) {
    try {
      res.json(await MinisterioService.listarPessoas());
    } catch (err) {
      next(err);
    }
  },

  async estrutura(req, res, next) {
    try {
      await EstruturaMinisterioService.exigirEdicao(req.usuario, req.params.id);
      res.json(await EstruturaMinisterioService.obter(req.params.id));
    } catch (err) {
      next(err);
    }
  },

  async salvarEstrutura(req, res, next) {
    try {
      res.json(await EstruturaMinisterioService.salvar(req.params.id, req.body, req.usuario));
    } catch (err) {
      next(err);
    }
  },
};

export default MinisterioController;
