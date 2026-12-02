/**
 * Envio de e-mails da Casa (remetente nao-responda@casadosdiscipulos.com.br).
 *
 * Dois jeitos, nesta ordem:
 *  1. Brevo pela API (HTTPS, porta 443): é o usado em produção, porque a DigitalOcean bloqueia as
 *     portas de SMTP (25/465/587) do servidor.
 *       BREVO_API_KEY=xkeysib-...           (Brevo > SMTP & API > Chaves de API)
 *       EMAIL_REMETENTE="Casa dos Discípulos <nao-responda@casadosdiscipulos.com.br>"
 *     O domínio precisa estar autenticado na Brevo (registros DNS na Hostinger).
 *  2. SMTP (ex.: caixa da Hostinger), onde as portas não são bloqueadas:
 *   SMTP_HOST=smtp.hostinger.com
 *   SMTP_PORT=465
 *   SMTP_USUARIO=nao-responda@casadosdiscipulos.com.br
 *   SMTP_SENHA=...                      (senha da caixa de e-mail)
 *   EMAIL_REMETENTE="Casa dos Discípulos <nao-responda@casadosdiscipulos.com.br>"
 *
 * Sem nenhum dos dois, o e-mail fica "indisponível" e a verificação por e-mail não é exigida
 * (ninguém fica travado). Em desenvolvimento, VERIFICACAO_DEV_CONSOLE=true mostra o código no log.
 */
import nodemailer from "nodemailer";

const HOST = process.env.SMTP_HOST || "";
const PORTA = Number(process.env.SMTP_PORT) || 465;
const USUARIO = process.env.SMTP_USUARIO || "";
const SENHA = process.env.SMTP_SENHA || "";
const BREVO_API_KEY = process.env.BREVO_API_KEY || "";
const REMETENTE = process.env.EMAIL_REMETENTE || (USUARIO ? `Casa dos Discípulos <${USUARIO}>` : "");

/** "Nome <email@x>" -> { name, email } */
export function separarRemetente(texto) {
  const m = String(texto || "").trim().match(/^"?([^"<]*?)"?\s*<([^>]+)>$/);
  if (m) return { name: m[1].trim() || "Casa dos Discípulos", email: m[2].trim() };
  return { name: "Casa dos Discípulos", email: String(texto || "").trim() };
}

export function modoConsole() {
  return process.env.NODE_ENV !== "production" && String(process.env.VERIFICACAO_DEV_CONSOLE).toLowerCase() === "true";
}

function usaBrevo() {
  return Boolean(BREVO_API_KEY && separarRemetente(REMETENTE).email);
}

function estaConfigurado() {
  return usaBrevo() || Boolean(HOST && USUARIO && SENHA);
}

/** Envio pela API transacional da Brevo (https://developers.brevo.com/reference/sendtransacemail) */
async function enviarPelaBrevo({ para, assunto, texto, html }) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: separarRemetente(REMETENTE),
      to: [{ email: para }],
      subject: assunto,
      htmlContent: html,
      textContent: texto,
      headers: { "Auto-Submitted": "auto-generated", "X-Auto-Response-Suppress": "All" },
    }),
    // Desiste antes da tela (que espera até 30 s pelo envio)
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const corpo = await res.json().catch(() => ({}));
    // Só o código do erro vai para o log (sem chave nem dados pessoais)
    const erro = new Error(`Brevo HTTP ${res.status}${corpo?.code ? ` (${corpo.code})` : ""}`);
    erro.code = corpo?.code || `HTTP_${res.status}`;
    throw erro;
  }
}

let transporte = null;
function obterTransporte() {
  if (!transporte) {
    transporte = nodemailer.createTransport({
      host: HOST,
      port: PORTA,
      secure: PORTA === 465,
      auth: { user: USUARIO, pass: SENHA },
      // Exige TLS válido (sem aceitar certificado falso no meio do caminho)
      tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
      // Desiste antes da tela (que espera até 30 s pelo envio) para a pessoa ver uma mensagem clara
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 15000,
    });
  }
  return transporte;
}

/** Mostra só o começo do endereço nos logs (dado pessoal) */
function mascararEmail(email) {
  const [nome, dominio] = String(email || "").split("@");
  if (!dominio) return "***";
  return `${nome.slice(0, 2)}***@${dominio}`;
}

const escapar = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * E-mail com o código, na identidade da Casa (azul-marinho, creme, laranja só no detalhe).
 * Tabelas e estilos inline: é o que funciona em Gmail, Outlook e celular.
 */
export function montarEmailDeCodigo({ nome, codigo, minutos }) {
  const primeiroNome = escapar(String(nome || "").trim().split(/\s+/)[0] || "discípulo");
  const digitos = escapar(codigo);
  const assunto = `${codigo} é o seu código da Casa dos Discípulos`;
  const texto = [
    `Olá, ${String(nome || "").trim().split(/\s+/)[0] || "discípulo"}!`,
    "",
    `Seu código para confirmar este e-mail na Casa dos Discípulos é: ${codigo}`,
    `Ele vale por ${minutos} minutos.`,
    "",
    "Não compartilhe este código com ninguém. A Casa nunca pede seu código por telefone ou mensagem.",
    "Se não foi você que pediu, pode ignorar este e-mail: nada muda na sua conta.",
    "",
    "Casa dos Discípulos · casadosdiscipulos.com.br",
  ].join("\n");

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(assunto)}</title></head>
<body style="margin:0;padding:0;background:#fffaf0;">
<div style="display:none;max-height:0;overflow:hidden;">Seu código: ${digitos}. Vale por ${minutos} minutos.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fffaf0;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6e2d8;">
<tr><td style="background:#00326c;padding:26px 32px;">
  <p style="margin:0;font:700 11px/1.4 Montserrat,Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#c1d3e3;">
    <span style="color:#ef9919;">&#9679;</span>&nbsp; Casa dos Discípulos</p>
  <p style="margin:10px 0 0;font:700 22px/1.3 Montserrat,Arial,sans-serif;color:#fffaf0;">Confirme seu e-mail</p>
</td></tr>
<tr><td style="padding:30px 32px 8px;font:400 15px/1.6 Montserrat,Arial,sans-serif;color:#2a2f2f;">
  <p style="margin:0 0 14px;">Olá, ${primeiroNome}!</p>
  <p style="margin:0 0 22px;">Use o código abaixo para confirmar que este e-mail é seu. Ele vale por <strong>${minutos} minutos</strong>.</p>
  <p style="margin:0 0 24px;text-align:center;">
    <span style="display:inline-block;padding:16px 26px;border-radius:14px;background:#eef3f8;border:1px solid #c1d3e3;font:700 34px/1 'Courier New',Courier,monospace;letter-spacing:10px;color:#00326c;">${digitos}</span>
  </p>
  <p style="margin:0 0 10px;font-size:13px;color:#5c6363;">Não compartilhe este código com ninguém. A Casa nunca pede seu código por telefone ou mensagem.</p>
  <p style="margin:0 0 26px;font-size:13px;color:#5c6363;">Se não foi você que pediu, pode ignorar este e-mail: nada muda na sua conta.</p>
</td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid #efece4;font:400 12px/1.5 Montserrat,Arial,sans-serif;color:#7a8080;">
  Casa dos Discípulos · <a href="https://casadosdiscipulos.com.br" style="color:#00326c;">casadosdiscipulos.com.br</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
  return { assunto, texto, html };
}

const EmailService = {
  /** Pode exigir verificação por e-mail? */
  disponivel() {
    return estaConfigurado() || modoConsole();
  },

  /**
   * Envia o código. Espera o servidor de e-mail aceitar (para avisar a pessoa se falhar).
   * @returns {Promise<{ ok: boolean, error?: string }>}
   */
  async enviarCodigo(destino, { nome, codigo, minutos }) {
    const { assunto, texto, html } = montarEmailDeCodigo({ nome, codigo, minutos });
    if (!estaConfigurado()) {
      if (modoConsole()) {
        console.log(`[E-mail · desenvolvimento] Código para ${mascararEmail(destino)}: ${codigo}`);
        return { ok: true };
      }
      return { ok: false, error: "E-mail não configurado" };
    }
    try {
      if (usaBrevo()) {
        await enviarPelaBrevo({ para: destino, assunto, texto, html });
        console.log("[E-mail] Código enviado (Brevo) para", mascararEmail(destino));
        return { ok: true };
      }
      await obterTransporte().sendMail({
        from: REMETENTE,
        to: destino,
        subject: assunto,
        text: texto,
        html,
        headers: { "Auto-Submitted": "auto-generated", "X-Auto-Response-Suppress": "All" },
      });
      console.log("[E-mail] Código enviado para", mascararEmail(destino));
      return { ok: true };
    } catch (err) {
      console.error("[E-mail] Falha ao enviar para", mascararEmail(destino), "-", err?.code || err?.message);
      return { ok: false, error: "Falha no envio" };
    }
  },
};

export default EmailService;
