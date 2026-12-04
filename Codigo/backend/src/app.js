import "./config/timezone.js";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import dotenv from "dotenv";
import path from "path";
import { protegerUploads } from "./config/uploadSeguro.js";
import { fileURLToPath } from "url";
import usuarioRoutes from "./routes/usuarioRoutes.js";
import verificacaoRoutes from "./routes/verificacaoRoutes.js";
import ModuloRoutes from "./routes/ModuloRoutes.js";
import CampoRoutes from "./routes/CampoPersonalizadoRoutes.js";
import AuthRoutes from "./routes/authRoutes.js";
import quizRoutes from "./routes/QuizRoutes.js";
import quizRespostaRoutes from "./routes/quizRespostaRoutes.js";
import LicaoRoutes from "./routes/licaoRoutes.js";
import FormularioRoutes from "./routes/FormularioRoutes.js";
import formularioRespostaRoutes from "./routes/formularioRespostaRoutes.js";
import celulaRoutes from "./routes/celulaRoutes.js";
import eventoRoutes from "./routes/eventoRoutes.js";
import escalaRoutes from "./routes/escalaRoutes.js";
import nivelRoutes from "./routes/nivelRoutes.js";
import staffRoutes from "./routes/staffRoutes.js";
import fotoSiteRoutes from "./routes/fotoSiteRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import usuarioCelulaRoutes from "./routes/usuarioCelulaRoutes.js";
import ministerioRoutes from "./routes/ministerioRoutes.js";
import notificacaoRoutes from "./routes/notificacaoRoutes.js";
import falaAiRoutes from "./routes/falaAiRoutes.js";
import segurancaRoutes from "./routes/segurancaRoutes.js";
import errorHandler from "./middlewares/errorHandler.js";
import { verificarAmbiente } from "./config/ambiente.js";
import { iniciarJobConcluirEscalas } from "./jobs/escalaConcluirJob.js";
import { iniciarJobLimpezaSeguranca } from "./jobs/segurancaLimpezaJob.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
verificarAmbiente();

const app = express();
app.disable("x-powered-by");

// Atrás do Nginx: usa o IP real do visitante (X-Forwarded-For) no rate limit.
// Sem isso, todos compartilham o IP do proxy e o limite vale para a igreja inteira.
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));

app.use(helmet({ contentSecurityPolicy: false }));

app.use(
  cors({
    // Sem CORS_ORIGIN: em produção nenhum outro site é aceito; no desenvolvimento, qualquer origem
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean)
      : process.env.NODE_ENV !== "production",
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));

// Respostas da API têm dados pessoais: navegador e proxies não guardam cópia
app.use("/api/", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // Em desenvolvimento o limite é alto para crawls E2E / hot reload
  limit:
    Number(process.env.RATE_LIMIT_MAX) ||
    (process.env.NODE_ENV === "production" ? 300 : 5000),
  message: { error: "Muitas requisições. Tente novamente em alguns minutos." },
});
app.use("/api/", limiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // Em desenvolvimento o limite é alto para suites E2E / hot reload
  limit: Number(process.env.AUTH_RATE_LIMIT_MAX) || (process.env.NODE_ENV === "production" ? 30 : 500),
  message: { error: "Muitas tentativas de login. Tente novamente em alguns minutos." },
});
app.use("/api/auth/login", authLimiter); // inclui /api/auth/login/2fa
app.use("/api/auth/senha", authLimiter);
app.use("/api/auth/2fa", authLimiter);

// Limite por conta + IP (além do limite por IP): impede testar várias senhas de um mesmo e-mail.
// Inclui o IP para que um estranho não consiga trancar o dono da conta; ataques espalhados por muitos
// IPs são barrados pelo bloqueio da conta inteira (ver BLOQUEIO em services/authService.js).
// Só conta tentativas que falharam.
const loginPorContaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "production" ? 10 : 200,
  skipSuccessfulRequests: true,
  // Só o passo da senha (o do código 2FA não tem e-mail no corpo e já conta no bloqueio da conta)
  skip: (req) => req.path !== "/",
  keyGenerator: (req) => `conta:${String(req.body?.email || "").trim().toLowerCase()}|${ipKeyGenerator(req.ip || "")}`,
  message: { error: "Muitas tentativas para esta conta. Aguarde 15 minutos ou fale com a secretaria." },
});
app.use("/api/auth/login", loginPorContaLimiter);

// Servir arquivos estáticos da pasta uploads (permite carregamento cross-origin para imagens no frontend)
app.use(
  "/uploads",
  protegerUploads, // só extensões seguras + cabeçalhos anti-script (ver config/uploadSeguro.js)
  express.static(path.join(__dirname, "../uploads"))
);

// Health check (raiz e /api/health para proxy Nginx)
app.get("/", (req, res) => {
  res.json({ message: "API Casa dos Discípulos - Online", status: "ok" });
});
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "casa-dos-discipulos-api" });
});

// Rotas de autenticação
app.use("/api/auth", AuthRoutes);

// Rotas de usuários
app.use("/api/usuarios", usuarioRoutes);

// Verificação de e-mail da própria conta
app.use("/api/verificacao", verificacaoRoutes);

// Rotas de Módulos (Escola de Discípulos)
app.use("/api/modulo", ModuloRoutes);

// Rotas de Campos Personalizados
app.use("/api/campo", CampoRoutes);

// Rotas de Quizzes
app.use("/api/quiz", quizRoutes);

// Rotas de Respostas de Quiz
app.use("/api/quiz-resposta", quizRespostaRoutes);

// Rotas de Lições (Secretaria das Células)
app.use("/api/licao", LicaoRoutes);

// Rotas de Formulários (Secretaria das Células)
app.use("/api/formulario", FormularioRoutes);

// Rotas de Respostas de Formulário
app.use("/api/formulario-resposta", formularioRespostaRoutes);

// Rotas de Células
app.use("/api/celula", celulaRoutes);

// Rotas de Eventos
app.use("/api/evento", eventoRoutes);

// Rotas de Escala (calendário, atribuições)
app.use("/api/escala", escalaRoutes);

// Rotas de Níveis
app.use("/api/nivel", nivelRoutes);

// Staff / estrutura da Casa (organograma)
app.use("/api/staff", staffRoutes);

// Fotos do site trocadas pela administração
app.use("/api/fotos-site", fotoSiteRoutes);

// Rotas de Upload
app.use("/api/upload", uploadRoutes);

// Célula principal do usuário (perfil)
app.use("/api/usuario-celula", usuarioCelulaRoutes);

// Ministérios
app.use("/api/ministerios", ministerioRoutes);

// Notificações
app.use("/api/notificacoes", notificacaoRoutes);

// Fala Aí Discípulo (devocional e palavra do dia)
app.use("/api/fala-ai", falaAiRoutes);

// Painel de segurança (admin): registro de acessos, sessões, bloqueios
app.use("/api/seguranca", segurancaRoutes);

// Rota da API que não existe: resposta em JSON (a página HTML padrão do Express revela o framework)
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Rota não encontrada" });
});

// Middleware de tratamento de erros deve vir por último
app.use(errorHandler);

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
  iniciarJobConcluirEscalas();
  iniciarJobLimpezaSeguranca();
});
