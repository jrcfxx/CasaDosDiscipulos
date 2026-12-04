import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PASTA_UPLOADS = path.join(__dirname, "..", "..", "uploads");

/**
 * Proteção contra encher o disco com envios de arquivo.
 *
 * 1. Cota por pessoa: cada conta pode enviar até UPLOADS_POR_HORA arquivos por hora
 *    (o limite geral da API é por IP; este segue a conta, mesmo trocando de rede).
 * 2. Reserva de disco: abaixo de ESPACO_MINIMO_MB livres, nenhum envio é aceito — assim o banco
 *    de dados e o resto do site continuam funcionando mesmo se alguém abusar com várias contas.
 *
 * Use DEPOIS do verificarToken e ANTES do multer (o arquivo nem chega a ser gravado).
 */
const UPLOADS_POR_HORA = Number(process.env.UPLOADS_POR_HORA) || (process.env.NODE_ENV === "production" ? 40 : 1000);
const ESPACO_MINIMO_MB = Number(process.env.ESPACO_MINIMO_MB) || 1024;

const limitePorUsuario = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: UPLOADS_POR_HORA,
  keyGenerator: (req) =>
    req.usuario?.id_usuario ? `upload:${req.usuario.id_usuario}` : `upload-ip:${ipKeyGenerator(req.ip || "")}`,
  message: { error: "Você enviou muitos arquivos na última hora. Aguarde um pouco e tente de novo." },
});

// Guarda a última leitura do disco por alguns segundos (não precisa consultar a cada envio)
let ultimaLeitura = { em: 0, livreMb: Infinity };

async function espacoLivreMb() {
  if (Date.now() - ultimaLeitura.em < 30_000) return ultimaLeitura.livreMb;
  try {
    await fs.promises.mkdir(PASTA_UPLOADS, { recursive: true });
    const s = await fs.promises.statfs(PASTA_UPLOADS);
    ultimaLeitura = { em: Date.now(), livreMb: (s.bavail * s.bsize) / (1024 * 1024) };
  } catch {
    // Sem como medir (sistema sem statfs): não bloqueia por isso
    ultimaLeitura = { em: Date.now(), livreMb: Infinity };
  }
  return ultimaLeitura.livreMb;
}

async function exigirEspacoLivre(req, res, next) {
  if ((await espacoLivreMb()) < ESPACO_MINIMO_MB) {
    console.error(`[seguranca] Envio recusado: menos de ${ESPACO_MINIMO_MB} MB livres no disco de uploads`);
    return res.status(507).json({
      error: "O servidor está sem espaço para novos arquivos no momento. Avise a secretaria.",
    });
  }
  next();
}

/** Cota por pessoa + reserva de disco, para usar nas rotas de envio de arquivo */
const limiteUpload = [limitePorUsuario, exigirEspacoLivre];

export default limiteUpload;
