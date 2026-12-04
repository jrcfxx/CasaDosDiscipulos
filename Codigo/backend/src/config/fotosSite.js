/**
 * Lugares do site cuja foto a administração pode trocar (tela "Fotos do site").
 * Só estas chaves são aceitas pela API. Os rótulos aparecem no registro de segurança.
 * As fotos originais e a prévia de cada lugar ficam no frontend (src/config/fotosSite.ts).
 */
export const LUGARES_FOTO = Object.freeze({
  "inicio-abertura": "Página inicial · Abertura",
  "inicio-celulas": "Página inicial · Células",
  "inicio-escola": "Página inicial · Escola de Discípulos",
  "inicio-casa": "Página inicial · Conheça a Casa",
  "inicio-portal": "Página inicial · Portal do Discípulo",
  "casa-abertura": "A Casa · Abertura",
  "casa-missao": "A Casa · Missão",
  "casa-visao": "A Casa · Visão",
  "casa-programacao": "A Casa · Programação",
  "casa-celulas": "A Casa · Células",
  "casa-pastores": "A Casa · Pastores",
  "celulas-abertura": "Células · Abertura",
  "escola-abertura": "Escola de Discípulos · Abertura",
  "entrada": "Tela de entrada (login)",
});

export const lugarExiste = (chave) => Object.prototype.hasOwnProperty.call(LUGARES_FOTO, String(chave));
