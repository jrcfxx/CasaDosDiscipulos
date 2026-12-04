import multer from "multer";
import { extensaoPermitida } from "../config/uploadSeguro.js";
import { ValidationError } from "../utils/AppError.js";

/**
 * Recebe uma foto no campo "foto" (multipart).
 * Fica na memória: o arquivo como veio nunca é gravado (quem usa regrava a imagem
 * com processarImagem, que confere se é mesmo uma foto e tira os metadados).
 */
const TAMANHO_MAXIMO = 15 * 1024 * 1024;

const enviar = multer({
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

export default receberFoto;
