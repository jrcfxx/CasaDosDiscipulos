/**
 * Texto formatado das aulas (Escola de Discípulos e lições).
 *
 * Um formato simples, parecido com o que se digita no WhatsApp, que a administração edita no
 * próprio sistema (nada fica fixo no código):
 *
 *   ## Título            ### Subtítulo
 *   **negrito**          *itálico*
 *   > “Versículo...” (Jo 3.16)        citação; a referência no fim aparece menor
 *   - item               1. item numerado       (dois espaços antes = subitem)
 *   - [ ] opção para marcar
 *   ____                 lacuna para completar
 *   | A | B |            tabela (a 2ª linha é |---|---|)
 *   ::: resumo  ...  :::           caixa de resumo
 *   ::: atividades  ...  :::       caixa de atividades / reflexão
 *
 * Aqui só se lê o texto e monta uma árvore; quem desenha é components/ui/TextoFormatado.tsx
 * (sempre com elementos React, nunca HTML cru).
 */

export type Inline =
  | { t: "texto"; v: string }
  | { t: "negrito"; filhos: Inline[] }
  | { t: "italico"; filhos: Inline[] }
  | { t: "lacuna" }
  | { t: "link"; url: string };

export interface ItemLista {
  conteudo: Inline[];
  marcar: boolean;
  subitens: ItemLista[];
  /** numerada: a lista dos subitens é numerada */
  subNumerada: boolean;
}

export type Bloco =
  | { t: "titulo"; nivel: 2 | 3; conteudo: Inline[] }
  | { t: "paragrafo"; linhas: Inline[][] }
  | { t: "citacao"; conteudo: Inline[]; referencia?: string }
  | { t: "lista"; numerada: boolean; inicio: number; itens: ItemLista[] }
  | { t: "tabela"; cabecalho: Inline[][]; linhas: Inline[][][] }
  | { t: "caixa"; tipo: "resumo" | "atividades"; blocos: Bloco[] };

const RE_ITEM = /^(\s*)(?:([-•])|(\d{1,3})[.)])\s+(.*)$/;
const RE_CAIXA = /^:::\s*(resumo|atividades)\s*$/i;
const RE_TABELA = /^\s*\|.*\|\s*$/;
const RE_SEPARADOR = /^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/;

/** Negrito, itálico, lacuna e links http(s) dentro de uma linha */
export function lerInline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|\*(?![\s*])(.+?)\*(?!\*)|(_{3,})|(https?:\/\/[^\s<>()"]+[^\s<>()".,;:!?])/g;
  let ultimo = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > ultimo) out.push({ t: "texto", v: s.slice(ultimo, m.index) });
    if (m[1] !== undefined) out.push({ t: "negrito", filhos: [{ t: "italico", filhos: lerInline(m[1]) }] });
    else if (m[2] !== undefined) out.push({ t: "negrito", filhos: lerInline(m[2]) });
    else if (m[3] !== undefined) out.push({ t: "italico", filhos: lerInline(m[3]) });
    else if (m[4] !== undefined) out.push({ t: "lacuna" });
    else if (m[5] !== undefined) out.push({ t: "link", url: m[5] });
    ultimo = m.index + m[0].length;
  }
  if (ultimo < s.length) out.push({ t: "texto", v: s.slice(ultimo) });
  return out;
}

/** "texto (Jo 3.16)" ou "texto — Autor" -> separa a referência do fim */
export function separarReferencia(s: string): { texto: string; referencia?: string } {
  const t = s.trim();
  const parenteses = t.match(/^(.*?[”"’.!?…])\s*[–—-]?\s*((?:\([^()]*\d[^()]*\)(?:\s*(?:e|;|,)\s*)?)+)\.?$/);
  if (parenteses && parenteses[1].length > 10) return { texto: parenteses[1], referencia: parenteses[2].trim() };
  const traco = t.match(/^(.*?[”"’.!?…])\s+[–—-]\s+([^–—]{2,80})$/);
  if (traco && traco[1].length > 10) return { texto: traco[1], referencia: traco[2].trim() };
  return { texto: t };
}

function celulas(linha: string): string[] {
  return linha
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function lerLista(linhas: string[]): { t: "lista"; numerada: boolean; inicio: number; itens: ItemLista[] } {
  const primeiro = linhas[0].match(RE_ITEM)!;
  const recuoBase = primeiro[1].length;
  const numerada = primeiro[3] !== undefined;
  const itens: ItemLista[] = [];
  for (const linha of linhas) {
    const m = linha.match(RE_ITEM);
    if (!m) {
      // linha solta logo abaixo de um item: continua o texto dele
      const ult = itens[itens.length - 1];
      if (ult) ult.conteudo.push({ t: "texto", v: " " }, ...lerInline(linha.trim()));
      continue;
    }
    let texto = m[4];
    const marcar = /^\[\s?\]\s*/.test(texto);
    if (marcar) texto = texto.replace(/^\[\s?\]\s*/, "");
    const item: ItemLista = { conteudo: lerInline(texto), marcar, subitens: [], subNumerada: false };
    const pai = itens[itens.length - 1];
    if (m[1].length > recuoBase && pai) {
      if (!pai.subitens.length) pai.subNumerada = m[3] !== undefined;
      pai.subitens.push(item);
    } else {
      itens.push(item);
    }
  }
  return { t: "lista", numerada, inicio: numerada ? Number(primeiro[3]) || 1 : 1, itens };
}

export function lerTextoFormatado(texto: string): Bloco[] {
  const linhas = String(texto ?? "").replace(/\r\n?/g, "\n").split("\n");
  let i = 0;

  const ler = (dentroDeCaixa: boolean): Bloco[] => {
    const blocos: Bloco[] = [];
    while (i < linhas.length) {
      const linha = linhas[i];
      const limpa = linha.trim();

      if (!limpa) {
        i++;
        continue;
      }
      if (limpa === ":::") {
        i++;
        if (dentroDeCaixa) return blocos;
        continue; // fechamento solto: ignora
      }
      const caixa = limpa.match(RE_CAIXA);
      if (caixa) {
        i++;
        blocos.push({ t: "caixa", tipo: caixa[1].toLowerCase() as "resumo" | "atividades", blocos: ler(true) });
        continue;
      }
      const titulo = limpa.match(/^(#{2,3})\s+(.+)$/);
      if (titulo) {
        blocos.push({ t: "titulo", nivel: titulo[1].length as 2 | 3, conteudo: lerInline(titulo[2]) });
        i++;
        continue;
      }
      if (limpa.startsWith(">")) {
        const partes: string[] = [];
        while (i < linhas.length && linhas[i].trim().startsWith(">")) {
          partes.push(linhas[i].trim().replace(/^>\s?/, ""));
          i++;
        }
        const { texto: t, referencia } = separarReferencia(partes.join(" "));
        blocos.push({ t: "citacao", conteudo: lerInline(t), referencia });
        continue;
      }
      if (RE_TABELA.test(linha) && i + 1 < linhas.length && RE_SEPARADOR.test(linhas[i + 1])) {
        const cabecalho = celulas(linha).map(lerInline);
        i += 2;
        const corpo: Inline[][][] = [];
        while (i < linhas.length && RE_TABELA.test(linhas[i])) {
          corpo.push(celulas(linhas[i]).map(lerInline));
          i++;
        }
        blocos.push({ t: "tabela", cabecalho, linhas: corpo });
        continue;
      }
      if (RE_ITEM.test(linha)) {
        const grupo: string[] = [];
        const primeiro = linha.match(RE_ITEM)!;
        const numerada = primeiro[3] !== undefined;
        while (i < linhas.length && linhas[i].trim() && !RE_CAIXA.test(linhas[i].trim()) && linhas[i].trim() !== ":::") {
          const l = linhas[i];
          const m = l.match(RE_ITEM);
          if (!m && (/^(#{2,3})\s/.test(l.trim()) || l.trim().startsWith(">") || RE_TABELA.test(l))) break;
          // trocar de "- " para "1. " na mesma margem começa outra lista
          if (grupo.length && m && m[1].length <= primeiro[1].length && (m[3] !== undefined) !== numerada) break;
          grupo.push(l);
          i++;
        }
        blocos.push(lerLista(grupo));
        continue;
      }
      // parágrafo: linhas seguidas até uma linha em branco ou outro bloco
      const par: Inline[][] = [];
      while (i < linhas.length) {
        const l = linhas[i];
        const lt = l.trim();
        if (!lt || lt === ":::" || RE_CAIXA.test(lt) || /^(#{2,3})\s/.test(lt) || lt.startsWith(">") || RE_ITEM.test(l)) break;
        if (RE_TABELA.test(l) && i + 1 < linhas.length && RE_SEPARADOR.test(linhas[i + 1])) break;
        par.push(lerInline(lt));
        i++;
      }
      if (par.length) blocos.push({ t: "paragrafo", linhas: par });
    }
    return blocos;
  };

  return ler(false);
}

/** Minutos de leitura (~200 palavras por minuto), para mostrar no topo da aula */
export function minutosDeLeitura(texto: string): number {
  const palavras = String(texto ?? "")
    .replace(/[*#>|:_-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(palavras / 200));
}
