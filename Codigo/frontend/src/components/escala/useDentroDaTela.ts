import { useLayoutEffect, type RefObject } from "react";

/**
 * Mantém um menu suspenso inteiro dentro da tela. Os menus abrem "para a direita" ou "para a esquerda"
 * do botão, mas em tela estreita o botão pode estar perto de uma borda e o menu sairia cortado.
 * Depois de abrir (e ao girar/redimensionar a tela) mede o menu e o empurra só o necessário.
 */
export function useDentroDaTela(painel: RefObject<HTMLElement | null>, aberto: boolean, margem = 8) {
  useLayoutEffect(() => {
    const el = painel.current;
    if (!aberto || !el) return;
    const ajustar = () => {
      el.style.transform = "";
      const r = el.getBoundingClientRect();
      const largura = document.documentElement.clientWidth;
      let dx = 0;
      if (r.left < margem) dx = margem - r.left;
      else if (r.right > largura - margem) dx = largura - margem - r.right;
      // Se o menu é mais largo que a tela, o CSS limita a largura; aqui só alinha à esquerda
      if (r.width > largura - 2 * margem) dx = margem - r.left;
      if (dx) el.style.transform = `translateX(${Math.round(dx)}px)`;
    };
    ajustar();
    window.addEventListener("resize", ajustar);
    return () => {
      window.removeEventListener("resize", ajustar);
      el.style.transform = "";
    };
  }, [painel, aberto, margem]);
}
