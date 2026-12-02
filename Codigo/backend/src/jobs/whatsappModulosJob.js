/**
 * Lembrete de módulos pendentes pelo WhatsApp (Escola de Discípulos).
 * DESLIGADO por padrão: mensagens em massa de um número novo levam o WhatsApp a bloquear o número
 * da Casa. Para ligar: WHATSAPP_LEMBRETE_MODULOS=true (e, se quiser, WHATSAPP_CRON_MODULOS).
 * Só vai para números confirmados por código.
 */

import cron from "node-cron";
import ModuloService from "../services/ModuloService.js";
import WhatsAppService from "../services/WhatsAppService.js";

const CRON_SEMANAL = process.env.WHATSAPP_CRON_MODULOS || "0 9 * * 1"; // Segunda 9h

function executarNotificacaoModulos() {
  if (!WhatsAppService.estaConectado()) {
    return;
  }
  ModuloService.getUsuariosComModulosPendentes()
    .then((usuarios) => {
      if (usuarios.length === 0) return;
      return Promise.all(
        usuarios.filter((u) => u.telefone_verificado_em).map((u) =>
          WhatsAppService.notificarModulosPendentes(
            { nome: u.nome, telefone: u.telefone },
            u.modulos
          )
        )
      );
    })
    .then(() => {
      // Sucesso silencioso
    })
    .catch((err) => {
      console.error("[Job WhatsApp Módulos] Erro:", err?.message || err);
    });
}

/**
 * Inicia o agendamento do job
 */
export function iniciarJobModulosWhatsApp() {
  if (String(process.env.WHATSAPP_LEMBRETE_MODULOS).toLowerCase() !== "true") {
    console.log("[Job] Lembrete de módulos pelo WhatsApp: desligado (WHATSAPP_LEMBRETE_MODULOS)");
    return;
  }
  cron.schedule(CRON_SEMANAL, executarNotificacaoModulos, {
    timezone: "America/Sao_Paulo",
  });
  console.log(`[Job] Notificação WhatsApp módulos agendada: ${CRON_SEMANAL} (America/Sao_Paulo)`);
}
