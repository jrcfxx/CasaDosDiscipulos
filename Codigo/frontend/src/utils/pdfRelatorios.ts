/**
 * PDFs do relatório de um formulário (quem enviou em cada semana/mês) e do organograma (Staff),
 * desenhados a partir dos dados, em papel branco.
 */
import { COR, type Rgb } from "./pdfMarca";
import { DocumentoPdf, TOM, mistura, type CelulaTabela, type ItemCelula, type Segmento } from "./pdfDocumento";
import { formatarDiaMes, haQuantoTempo, rotuloCurto } from "../components/formularios/periodoRelatorio";
import type { RelatorioFormulario } from "../services/formularioRespostaService";
import type { StaffEstrutura, StaffItem } from "../services/staffService";

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

// ---------------------------------------------------------------- relatório do formulário

export async function pdfRelatorioFormulario(
  titulo: string,
  periodo: string,
  dados: RelatorioFormulario,
  opcoes: { explicacao?: string; unidade?: string; blob?: boolean } = {}
) {
  const r = dados.resumo;
  const freq = !!dados.frequencia;
  const totais = r.totais;
  // muitas semanas ou muitos campos somados: paisagem
  const colunas = (freq ? dados.janelas.length + 2 : 1) + 1 + totais.length;
  const doc = await DocumentoPdf.criar({
    titulo: `${titulo.replace(/^\[TESTE\]\s*/, "")}`,
    subtitulo: [periodo, opcoes.explicacao].filter(Boolean).join(" · "),
    paisagem: colunas > 6,
  });

  doc.indicadores([
    ...(r.emDia !== null ? [{ valor: `${r.emDia} de ${r.celulas}`, rotulo: "células em dia", alerta: !!r.atrasadas }] : []),
    ...(r.pontualidade !== null
      ? [{ valor: `${r.pontualidade}%`, rotulo: "dos relatórios no prazo", detalhe: `${r.enviosCumpridos} de ${r.enviosEsperados} esperados` }]
      : []),
    { valor: String(r.respostas), rotulo: r.respostas === 1 ? "relatório recebido" : "relatórios recebidos" },
    ...totais.map((t) => ({
      valor: fmt(t.soma),
      rotulo: rotuloCurto(t.label),
      detalhe: t.media !== null ? `média de ${fmt(t.media)} por relatório` : undefined,
    })),
  ]);

  if (!dados.celulas.length) {
    doc.espaco(12);
    doc.paragrafo("Nenhuma célula ativa para acompanhar.", { cor: TOM.suave });
    return doc.gerar({ blob: opcoes.blob });
  }

  const fundoOk: Rgb = mistura(TOM.ok, [255, 255, 255], 0.1);
  const fundoAtraso: Rgb = mistura(TOM.erro, [255, 255, 255], 0.09);
  doc.secao("Envios por célula", { junto: 80 });
  doc.tabela({
    colunas: [
      { titulo: "Célula", max: 190 },
      ...(freq
        ? dados.janelas.map((j) => ({ titulo: j.estado === "em_andamento" ? `${j.rotulo} (atual)` : j.rotulo, alinhar: "center" as const, max: 70 }))
        : [{ titulo: "Relatórios", alinhar: "center" as const }]),
      ...(freq ? [{ titulo: "Situação", alinhar: "center" as const, max: 80 }] : []),
      { titulo: "Último envio", max: 90 },
      ...totais.map((t) => ({ titulo: rotuloCurto(t.label), alinhar: "right" as const, max: 70 })),
    ],
    linhas: dados.celulas.map((c) => {
      const nome: Segmento[] = [
        { t: c.nome, estilo: "bold", cor: COR.marinho },
        ...(c.ativa ? [] : [{ t: " (inativa)", estilo: "italic" as const, cor: TOM.suave }]),
        { t: `\n${c.lideres.length ? c.lideres.join(", ") : "Sem líder"}`, cor: TOM.suave },
      ];
      const marcas: ItemCelula[] = freq
        ? c.janelas.map(
            (s): CelulaTabela =>
              s.situacao === "enviado"
                ? s.envios > 1
                  ? { conteudo: "", marca: "ok", nota: { t: `${s.envios}×`, estilo: "bold", cor: TOM.ok } }
                  : { conteudo: "", marca: "ok" }
                : s.situacao === "faltou"
                  ? { conteudo: "", marca: "falta" }
                  : { conteudo: "", marca: "ponto" }
          )
        : [String(c.respostas)];
      const situacao: ItemCelula[] = freq
        ? [
            c.faltas === 0
              ? { conteudo: [{ t: "Em dia", estilo: "semi", cor: TOM.ok }], fundo: fundoOk }
              : { conteudo: [{ t: `${c.faltas} ${c.faltas === 1 ? "pendente" : "pendentes"}`, estilo: "semi", cor: TOM.erro }], fundo: fundoAtraso },
          ]
        : [];
      const ultimo: ItemCelula = c.ultimoEnvio
        ? [{ t: formatarDiaMes(c.ultimoEnvio) }, { t: `\n${haQuantoTempo(c.ultimoEnvio)}`, cor: TOM.suave }]
        : [{ t: "Nenhum no período", estilo: "italic", cor: c.faltas > 0 ? TOM.erro : TOM.suave }];
      const somas: ItemCelula[] = totais.map((t) => {
        const v = c.totais.find((x) => x.id === t.id)?.soma;
        return v == null ? [{ t: "—", cor: TOM.fraco }] : fmt(v);
      });
      return { celulas: [nome, ...marcas, ...situacao, ultimo, ...somas] };
    }),
    tam: 8.2,
  });
  if (freq) {
    doc.espaco(8);
    doc.legenda([
      { marca: "ok", texto: "enviado" },
      { marca: "falta", texto: "não enviado" },
      { marca: "ponto", texto: `${opcoes.unidade || "período"} em andamento (ainda não conta como atraso)` },
    ]);
  }
  return doc.gerar({ blob: opcoes.blob });
}

// ---------------------------------------------------------------- organograma (Staff)

interface CaixaStaff {
  item: StaffItem;
  nivel: number;
}

const achatar = (itens: StaffItem[], nivel = 0): CaixaStaff[] =>
  [...itens].sort((a, b) => a.ordem - b.ordem).flatMap((i) => [{ item: i, nivel }, ...achatar(i.filhos || [], nivel + 1)]);

/**
 * Organograma em colunas (uma por grupo: Diretoria, Ministerial...). Escolhe o maior tamanho de
 * letra em que tudo cabe numa página; se nem no menor couber, as colunas continuam na página seguinte.
 */
export async function pdfStaff(estrutura: StaffEstrutura, opcoes: { blob?: boolean } = {}) {
  const grupos = [...estrutura.itens].sort((a, b) => a.ordem - b.ordem);
  const doc = await DocumentoPdf.criar({
    titulo: estrutura.titulo || "Staff e Estrutura",
    subtitulo: estrutura.subtitulo || undefined,
    paisagem: grupos.length > 2,
  });
  const { pdf } = doc;
  const n = Math.max(1, grupos.length);
  const VAO = 12;
  const wCol = (doc.util - VAO * (n - 1)) / n;
  const RECUO = 10;
  const colunas = grupos.map((g) => achatar(g.filhos || []));

  const medir = (tam: number) => {
    const entre = tam * 1.35;
    const caixas = colunas.map((col) =>
      col.map(({ item, nivel }) => {
        const w = wCol - nivel * RECUO - 14;
        const t = doc.quebrar(item.titulo, w, tam, "bold");
        const p = doc.quebrar(item.pessoas?.trim() || "A definir", w, tam - 0.6, item.pessoas?.trim() ? "normal" : "italic");
        return { nivel, item, t, p, h: (t.length + p.length) * entre + 10 };
      })
    );
    const hCab = tam * 1.4 + 14;
    const alturas = caixas.map((c) => hCab + 6 + c.reduce((s, x) => s + x.h + 4, 0));
    return { tam, entre, caixas, hCab, altura: Math.max(0, ...alturas) };
  };
  const disponivel = doc.base - doc.y;
  let layout = medir(9);
  for (const tam of [8.5, 8, 7.5, 7, 6.6]) {
    if (layout.altura <= disponivel) break;
    layout = medir(tam);
  }

  const { tam, entre, caixas, hCab } = layout;
  const yIni = doc.y;
  let maiorY = yIni;
  const paginaInicial = pdf.getNumberOfPages();
  grupos.forEach((g, k) => {
    pdf.setPage(paginaInicial);
    const x = doc.x0 + k * (wCol + VAO);
    let y = yIni;
    pdf.setFillColor(...COR.marinho);
    pdf.roundedRect(x, y, wCol, hCab, 4, 4, "F");
    doc.fonte("bold", tam + 0.5);
    pdf.setTextColor(...TOM.branco);
    pdf.setCharSpace(0.8);
    pdf.text(doc.caber(g.titulo.toUpperCase(), wCol - 16, "bold", tam + 0.5), x + wCol / 2, y + hCab / 2 + tam * 0.35, { align: "center" });
    pdf.setCharSpace(0);
    y += hCab + 6;
    let pagina = paginaInicial;
    for (const c of caixas[k]) {
      if (y + c.h > doc.base) {
        pagina++;
        if (pdf.getNumberOfPages() < pagina) pdf.addPage();
        pdf.setPage(pagina);
        y = 50;
      }
      const xc = x + c.nivel * RECUO;
      const wc = wCol - c.nivel * RECUO;
      if (c.nivel > 0) {
        pdf.setDrawColor(...COR.azul);
        pdf.setLineWidth(1);
        pdf.line(xc - RECUO / 2, y - 4, xc - RECUO / 2, y + c.h);
      }
      const destaque = c.nivel === 0 && (c.item.filhos || []).length > 0;
      pdf.setFillColor(...(destaque ? TOM.faixa : c.nivel === 0 ? TOM.caixa : mistura(COR.azul, [255, 255, 255], 0.1)));
      pdf.roundedRect(xc, y, wc, c.h, 3, 3, "F");
      let ty = y + 5;
      ty += doc.escrever(c.t, xc + 7, ty, tam, entre, { cor: COR.marinho });
      doc.escrever(c.p, xc + 7, ty, tam - 0.6, entre, { cor: c.item.pessoas?.trim() ? TOM.texto : TOM.suave });
      y += c.h + 4;
    }
    if (pagina === pdf.getNumberOfPages()) maiorY = Math.max(maiorY, y);
  });
  pdf.setPage(pdf.getNumberOfPages());
  doc.y = maiorY;
  return doc.gerar({ blob: opcoes.blob });
}
