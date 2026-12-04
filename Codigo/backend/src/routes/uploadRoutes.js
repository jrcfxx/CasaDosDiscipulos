import express from "express";
import multer from "multer";
import { extensaoPermitida } from "../config/uploadSeguro.js";
import { otimizarArquivoDeImagem } from "../middlewares/otimizarImagem.js";
import verificarToken from "../middlewares/authMiddleware.js";
import limiteUpload from "../middlewares/limiteUpload.js";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Diretório para salvar uploads de campos personalizados
const uploadDir = path.join(__dirname, "..", "..", "uploads", "campos");

// Criar diretório se não existir
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configuração de armazenamento para campos personalizados
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    // Gera nome único: nome-original-limpo-timestamp-aleatório (o nome original vem do navegador:
    // fica só com letras, números, "-" e "_", para não virar caminho nem nome estranho no disco)
    const uniqueSuffix = Date.now() + "-" + crypto.randomBytes(6).toString("hex");
    const ext = path.extname(file.originalname || "").toLowerCase();
    const basename =
      path.basename(file.originalname || "", path.extname(file.originalname || ""))
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "")
        .slice(0, 60) || "arquivo";
    const filename = `${basename}-${uniqueSuffix}${ext}`;
    cb(null, filename);
  },
});

// Configuração do multer para campos personalizados
const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
  },
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      "application/pdf",
      "application/x-pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "text/plain",
      "text/csv",
      "application/rtf",
      "application/vnd.oasis.opendocument.text",
      "application/vnd.oasis.opendocument.spreadsheet",
      "application/vnd.oasis.opendocument.presentation",
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/gif",
      "image/webp",
      "image/bmp",
      "audio/mpeg",
      "audio/wav",
      "audio/ogg",
      "audio/mp4",
      "video/mp4",
      "video/mpeg",
      "video/webm",
      "video/ogg",
      "application/zip",
      "application/x-zip-compressed",
      "application/x-rar-compressed",
      "application/x-7z-compressed",
    ];

    // Extensões permitidas como fallback (alguns navegadores enviam MIME incorreto)
    const ext = path.extname(file.originalname || "").toLowerCase();
    const allowedExts = [
      ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
      ".txt", ".csv", ".rtf", ".odt", ".ods", ".odp",
      ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp",
      ".mp3", ".wav", ".ogg", ".m4a", ".mp4", ".webm",
      ".zip", ".rar", ".7z",
    ];

    // A extensão decide como o arquivo é servido: precisa estar na lista.
    // O MIME vem do navegador (falsificável e às vezes incorreto), então não é usado para liberar.
    void allowedMimes;
    const extOk = allowedExts.includes(ext) && extensaoPermitida(file.originalname);

    if (extOk) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Tipo não permitido: ${file.mimetype}. Use PDF, Word, imagens, áudio ou vídeo.`
        ),
        false
      );
    }
  },
});

/**
 * POST /api/upload/campo
 * Upload de arquivo para campo personalizado - requer autenticação
 */
router.post("/campo", verificarToken, limiteUpload, (req, res) => {
  upload.single("file")(req, res, async (err) => {
    if (err) {
      console.error("Erro ao fazer upload:", err);

      // Trata erros específicos do multer
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            error: "Arquivo muito grande. Tamanho máximo permitido: 10MB",
          });
        }
        return res.status(400).json({ error: err.message });
      }

      // Erro de validação de tipo de arquivo
      return res.status(400).json({ error: err.message });
    }

    try {
      if (!req.file) {
        const contentType = req.get("Content-Type") || "";
        if (!contentType.includes("multipart/form-data")) {
          return res.status(400).json({
            error:
              "Requisição inválida. Use multipart/form-data com o campo 'file'.",
          });
        }
        return res.status(400).json({ error: "Nenhum arquivo enviado" });
      }

      await otimizarArquivoDeImagem(req.file);

      // Retorna o caminho relativo do arquivo
      const filePath = `/uploads/campos/${req.file.filename}`;

      res.status(200).json({
        message: "Arquivo enviado com sucesso",
        path: filePath,
        filename: req.file.filename,
        originalname: req.file.originalname,
        size: req.file.size,
      });
    } catch (error) {
      console.error("Erro ao processar upload:", error);
      res.status(500).json({ error: "Erro ao processar upload do arquivo" });
    }
  });
});

export default router;
